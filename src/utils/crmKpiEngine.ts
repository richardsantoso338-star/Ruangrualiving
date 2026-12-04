import {
  B2bCompany,
  B2bCompanyOrder,
  CUSTOMER_SOURCES,
  CoPurchaseBundleRow,
  CompanyEwsMonitoringSummary,
  CustomerComplaintRecord,
  CustomerRfmPredictionRow,
  CustomerSource,
  CustomerSurveyRecord,
  DataQualityAuditResult,
  DataQualityCheckSummary,
  DataQualityFlaggedRecord,
  EMPLOYEE_MONTHLY_REVENUE_TARGET_IDR,
  EarlyWarningCaseRecord,
  EarlyWarningHandlingStatus,
  EarlyWarningSeverity,
  EarlyWarningThresholdConfig,
  EmployeeDeclineWarning,
  EmployeeEwsReport,
  EmployeeEwsStatus,
  EmployeeEwsTrend,
  EmployeeKpiPeriodKey,
  EmployeeMonthlyRevenuePoint,
  EmployeePerformanceStatusLabel,
  EmployeeSalesKpiRow,
  EmployeeSalesKpiSummary,
  JAKARTA_AREAS,
  LoyaltyConfig,
  LoyaltyTier,
  RuangrupaCrmDatabase,
  ProductDemandForecastRow,
  RegisteredUser,
  RetailIntelligenceSuite,
  isJakartaCity,
  normalizeB2bProspectStatus,
  normalizeJakartaCity,
} from '../types/crm';
import {
  DEFAULT_EARLY_WARNING_THRESHOLDS,
  DEFAULT_LOYALTY_CONFIG,
  formatIdr,
  getB2bLoyaltyTierByCount,
  inferCustomerSourceFromLeadSource,
  inferProvinceFromCity,
} from '../data/seedData';
import { parseCrmDateMs } from './analyticsEngine';

export type KpiPeriodPreset = 'all' | '30d' | '90d' | '1y' | 'custom';

export interface KpiMetricResult {
  key: string;
  label: string;
  category: string;
  value: number | null;
  displayValue: string;
  unit: '%' | 'IDR' | 'skor' | 'pelanggan' | 'transaksi';
  prevValue: number | null;
  prevDisplayValue: string;
  deltaValue: number | null;
  deltaLabel: string;
  trendDirection: 'up' | 'down' | 'neutral';
  higherIsBetter: boolean;
  sampleSize: number;
  formula: string;
  calculationDetail: string;
  dataSource: string;
  periodLabel: string;
  limitationNote?: string;
}

export interface CustomerLoyaltyProfile {
  companyId: number;
  ptName: string;
  brandName: string;
  city: string;
  province: string;
  assignedStaff: string;
  customerSource: CustomerSource;
  isCustomer: boolean;
  prospectStatus: string;
  /** Only paid & completed purchases on official B2B customer accounts */
  ordersCount: number;
  /** Unpaid or canceled transactions excluded from tier progression */
  excludedOrdersCount: number;
  discountPercent: number;
  nextTier: LoyaltyTier | null;
  nextTierMinPurchases: number | null;
  purchasesNeededForNextTier: number;
  totalGrossSpendIdr: number;
  totalDiscountIdr: number;
  totalNetSpendIdr: number;
  realizedRevenueIdr: number;
  avgOrderValueIdr: number | null;
  lastOrderMs: number | null;
  daysSinceLastOrder: number | null;
  tier: LoyaltyTier;
  potentiallyInactive: boolean;
  /** Qualifying completed paid orders */
  orders: B2bCompanyOrder[];
  /** Complete transaction history (including unpaid/canceled) for Admin visibility */
  allOrders: B2bCompanyOrder[];
}

export interface LocationTrendRow {
  locationKey: string;
  province: string;
  city: string;
  customersCount: number;
  uniqueBuyers: number;
  successfulOrdersCount: number;
  prevOrdersCount: number;
  totalRevenueIdr: number;
  prevRevenueIdr: number;
  revenueDeltaPct: number | null;
  purchaseFrequency: number | null;
  repeatPurchaseRatePct: number | null;
  retentionRatePct: number | null;
  averageOrderValueIdr: number | null;
  topProductName: string;
  topProductUnits: number;
  favoriteCategory: string;
}

export interface EvaluatedWarningItem {
  alertKey: string;
  companyId: number;
  companyName: string;
  issueType: string;
  decliningIndicator: string;
  prevValue: string;
  currValue: string;
  pctChange: number | null;
  severity: EarlyWarningSeverity;
  recommendedAction: string;
  alertDate: string;
  alertDateMs: number;
  handlingStatus: EarlyWarningHandlingStatus;
  handlingNotes: string;
  updatedBy?: string;
  activityHistory: Array<{ date: string; summary: string; channel: string }>;
}

export interface B2bDiscountPricingResult {
  eligible: boolean;
  blockedReason?: string;
  grossAmountIdr: number;
  discountPercent: number;
  discountAmountIdr: number;
  netAmountIdr: number;
  loyaltyDiscountApplied: boolean;
}

export const ACTIVE_CUSTOMER_DEFINITION =
  'Customer B2B resmi (isCustomer = true / status Approve) dengan transaksi berstatus dibayar & selesai (bukan Dibatalkan maupun Menunggu Pembayaran).';

/**
 * Ketentuan #1 & #2: Hitung hanya transaksi yang berhasil dibayar dan diselesaikan.
 * Transaksi batal ('Dibatalkan') dan belum dibayar ('Menunggu Pembayaran') tidak dihitung.
 */
export function isCompletedPaidOrder(order?: Pick<B2bCompanyOrder, 'paymentStatus'> | null): boolean {
  if (!order) return false;
  return (
    order.paymentStatus !== 'Dibatalkan' &&
    order.paymentStatus !== 'Menunggu Pembayaran'
  );
}

/**
 * Penentuan tingkatan loyalitas B2B berdasarkan jumlah pembelian selesai & dibayar:
 * - < 3 = Reguler (0%)
 * - 3..6 = Copper (3%)
 * - 7..14 = Silver (7%)
 * - >= 15 = Gold (15%)
 */
export function getB2bLoyaltyTier(
  completedPaidCount: number,
  config?: LoyaltyConfig
): {
  tier: LoyaltyTier;
  discountPercent: number;
  nextTier: LoyaltyTier | null;
  nextTierMinPurchases: number | null;
  purchasesNeededForNextTier: number;
} {
  const count = Math.max(0, Math.floor(completedPaidCount || 0));
  const rules = config?.tierRules?.length ? config.tierRules : DEFAULT_LOYALTY_CONFIG.tierRules;

  // Sort ascending by minPurchases to locate highest achieved tier & next tier
  const asc = [...rules].sort((a, b) => a.minPurchases - b.minPurchases);
  let achieved = asc[0] || { tier: 'Reguler' as LoyaltyTier, minPurchases: 0, maxPurchases: 2, discountPercent: 0, benefitSummary: '' };
  for (const r of asc) {
    if (count >= r.minPurchases) {
      achieved = r;
    }
  }

  // Also cross-check canonical mapping if rules lack exact bounds
  const canonical = getB2bLoyaltyTierByCount(count);
  const tier = achieved?.tier || canonical.tier;
  const discountPercent =
    typeof achieved?.discountPercent === 'number'
      ? achieved.discountPercent
      : canonical.discountPercent;

  const nextRule = asc.find((r) => r.minPurchases > count) || null;
  return {
    tier,
    discountPercent,
    nextTier: nextRule ? nextRule.tier : null,
    nextTierMinPurchases: nextRule ? nextRule.minPurchases : null,
    purchasesNeededForNextTier: nextRule ? Math.max(0, nextRule.minPurchases - count) : 0,
  };
}

/**
 * Rumus diskon loyalitas B2B:
 *   Diskon = Harga Produk * Persentase Diskon
 *   Total Pembayaran = Harga Produk - Diskon
 * Ketentuan #8: Hanya berlaku untuk customer perusahaan B2B (isCustomer === true).
 * Ketentuan #9: Pastikan diskon tidak diterapkan dua kali pada transaksi yang sama.
 */
export function calculateB2bDiscountPricing(params: {
  grossAmountIdr: number;
  isCustomer: boolean;
  discountPercent: number;
  alreadyDiscounted?: boolean;
}): B2bDiscountPricingResult {
  const gross = Math.max(0, Math.round(params.grossAmountIdr || 0));

  if (!params.isCustomer) {
    return {
      eligible: false,
      blockedReason: 'Diskon loyalitas hanya berlaku untuk customer perusahaan B2B resmi.',
      grossAmountIdr: gross,
      discountPercent: 0,
      discountAmountIdr: 0,
      netAmountIdr: gross,
      loyaltyDiscountApplied: false,
    };
  }

  if (params.alreadyDiscounted) {
    return {
      eligible: false,
      blockedReason: 'Diskon loyalitas sudah diterapkan pada transaksi ini dan tidak dapat digandakan.',
      grossAmountIdr: gross,
      discountPercent: 0,
      discountAmountIdr: 0,
      netAmountIdr: gross,
      loyaltyDiscountApplied: true,
    };
  }

  const pct = Math.max(0, Math.min(100, Number(params.discountPercent) || 0));
  const discountAmountIdr = Math.min(gross, Math.round((gross * pct) / 100));
  const netAmountIdr = Math.max(0, gross - discountAmountIdr);

  return {
    eligible: true,
    grossAmountIdr: gross,
    discountPercent: pct,
    discountAmountIdr,
    netAmountIdr,
    loyaltyDiscountApplied: pct > 0,
  };
}

export function resolvePeriodWindow(
  preset: KpiPeriodPreset,
  customStart: string,
  customEnd: string,
  companies: B2bCompany[],
  nowMs: number = Date.now()
): {
  startMs: number;
  endMs: number;
  prevStartMs: number;
  prevEndMs: number;
  periodLabel: string;
} {
  const endObj = new Date(nowMs);
  endObj.setHours(23, 59, 59, 999);
  let endMs = endObj.getTime();
  let startMs: number;
  let periodLabel: string;

  if (preset === '30d') {
    const s = new Date(endMs);
    s.setDate(s.getDate() - 29);
    s.setHours(0, 0, 0, 0);
    startMs = s.getTime();
    periodLabel = '30 Hari Terakhir';
  } else if (preset === '90d') {
    const s = new Date(endMs);
    s.setDate(s.getDate() - 89);
    s.setHours(0, 0, 0, 0);
    startMs = s.getTime();
    periodLabel = '90 Hari Terakhir';
  } else if (preset === '1y') {
    const s = new Date(endMs);
    s.setFullYear(s.getFullYear() - 1);
    s.setHours(0, 0, 0, 0);
    startMs = s.getTime();
    periodLabel = '12 Bulan Terakhir';
  } else if (preset === 'custom' && customStart && customEnd) {
    const sParsed = Date.parse(`${customStart}T00:00:00+07:00`);
    const eParsed = Date.parse(`${customEnd}T23:59:59+07:00`);
    startMs = Number.isFinite(sParsed) ? sParsed : endMs - 89 * 86400000;
    endMs = Number.isFinite(eParsed) ? eParsed : endMs;
    if (startMs > endMs) [startMs, endMs] = [endMs, startMs];
    periodLabel = `${customStart} s/d ${customEnd}`;
  } else {
    let earliest = endMs - 179 * 86400000;
    for (const c of companies) {
      const cMs = parseCrmDateMs(c.createdAt, c.createdAtMs, nowMs);
      if (cMs < earliest) earliest = cMs;
      for (const o of c.orders || []) {
        const oMs = parseCrmDateMs(o.orderDate || o.createdAt, o.orderDateMs, nowMs);
        if (oMs < earliest) earliest = oMs;
      }
    }
    const s = new Date(earliest);
    s.setHours(0, 0, 0, 0);
    startMs = s.getTime();
    periodLabel = 'Semua Periode';
  }

  const durationMs = Math.max(86400000, endMs - startMs);
  const prevEndMs = startMs - 1;
  const prevStartMs = prevEndMs - durationMs;

  return { startMs, endMs, prevStartMs, prevEndMs, periodLabel };
}

export function deduplicateSuccessfulOrders(
  companies: B2bCompany[],
  nowMs: number = Date.now()
): Array<{ company: B2bCompany; order: B2bCompanyOrder; orderMs: number }> {
  const seenKeys = new Set<string>();
  const rows: Array<{ company: B2bCompany; order: B2bCompanyOrder; orderMs: number }> = [];

  for (const company of companies) {
    if (company.isArchived || !company.isCustomer) continue;
    for (const order of company.orders || []) {
      if (!isCompletedPaidOrder(order)) continue;
      const dedupeKey = `${company.id}:${order.orderNumber || order.id}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      const orderMs = parseCrmDateMs(order.orderDate || order.createdAt, order.orderDateMs, nowMs);
      rows.push({ company, order, orderMs });
    }
  }
  return rows;
}

export function computeCustomerLoyaltyProfiles(
  db: RuangrupaCrmDatabase,
  nowMs: number = Date.now()
): CustomerLoyaltyProfile[] {
  const cfg: LoyaltyConfig = db.loyaltyConfig || DEFAULT_LOYALTY_CONFIG;
  const companies = db.b2bCompanies.filter((c) => !c.isArchived);
  const allValidOrders = deduplicateSuccessfulOrders(companies, nowMs);

  const ordersByComp = new Map<number, Array<{ order: B2bCompanyOrder; orderMs: number }>>();
  const seenKeysByComp = new Map<number, Set<string>>();
  for (const row of allValidOrders) {
    const list = ordersByComp.get(row.company.id) || [];
    list.push({ order: row.order, orderMs: row.orderMs });
    ordersByComp.set(row.company.id, list);

    const kSet = seenKeysByComp.get(row.company.id) || new Set<string>();
    if (row.order.orderNumber) kSet.add(row.order.orderNumber);
    seenKeysByComp.set(row.company.id, kSet);
  }

  // Also include completed paid storefront orders linked by companyName or companyEmail
  for (const sOrd of db.orders || []) {
    if (!isCompletedPaidOrder(sOrd)) continue;
    const ordCo = (sOrd.companyName || '').trim().toLowerCase();
    const ordEmail = (sOrd.customerEmail || '').trim().toLowerCase();
    if (!ordCo && !ordEmail) continue;

    const matchedComp = companies.find((c) => {
      if (!c.isCustomer) return false;
      const ptMatch = Boolean(ordCo && c.ptName.trim().toLowerCase() === ordCo);
      const emailMatch = Boolean(ordEmail && (c.companyEmail || '').trim().toLowerCase() === ordEmail);
      return ptMatch || emailMatch;
    });
    if (!matchedComp) continue;

    const kSet = seenKeysByComp.get(matchedComp.id) || new Set<string>();
    if (kSet.has(sOrd.orderNumber)) continue;
    kSet.add(sOrd.orderNumber);
    seenKeysByComp.set(matchedComp.id, kSet);

    const oMs = parseCrmDateMs(sOrd.createdAt, sOrd.createdAtMs, nowMs);
    const itemsNet = Math.max(
      0,
      Math.round(Number(sOrd.totalAmount) || 0) - Math.max(0, Number(sOrd.shippingFee) || 0)
    );
    const itemsGross = Math.max(itemsNet, Math.round(Number(sOrd.subtotalAmount) || itemsNet));
    const totalQty = (sOrd.items || []).reduce((s, it) => s + Math.max(1, Number(it.qty) || 1), 0) || 20;
    const virtualOrder: B2bCompanyOrder = {
      id: 900000 + oMs % 100000,
      orderNumber: sOrd.orderNumber,
      productId: sOrd.items?.[0]?.productId,
      productName: sOrd.items?.map((i) => i.name).join(', ') || 'Pesanan Portal',
      qty: totalQty,
      grossAmountIdr: itemsGross,
      discountPercent:
        itemsGross > 0 && itemsGross > itemsNet
          ? Math.round(((itemsGross - itemsNet) / itemsGross) * 100)
          : 0,
      discountFixedIdr: Math.max(0, itemsGross - itemsNet),
      netAmountIdr: itemsNet,
      orderDate: sOrd.createdAt,
      orderDateMs: oMs,
      paymentStatus: sOrd.paymentStatus,
      createdBy: sOrd.customerUsername || 'Portal',
      notes: sOrd.notes || 'Order dari Portal Pelanggan',
      createdAt: sOrd.createdAt,
      loyaltyTierAtOrder: sOrd.loyaltyTierApplied,
      loyaltyDiscountApplied: Boolean(itemsGross > itemsNet),
    };
    const list = ordersByComp.get(matchedComp.id) || [];
    list.push({ order: virtualOrder, orderMs: oMs });
    ordersByComp.set(matchedComp.id, list);
  }

  const cycleDays = 180;

  return companies.map((comp) => {
    const rawOrders = (comp.isCustomer ? comp.orders || [] : [])
      .slice()
      .sort(
        (a, b) =>
          parseCrmDateMs(b.orderDate || b.createdAt, b.orderDateMs, nowMs) -
          parseCrmDateMs(a.orderDate || a.createdAt, a.orderDateMs, nowMs)
      );

    const validList = (ordersByComp.get(comp.id) || []).sort((a, b) => b.orderMs - a.orderMs);
    const ordersCount = comp.isCustomer ? validList.length : 0;
    const excludedOrdersCount = comp.isCustomer ? Math.max(0, rawOrders.length - Math.min(rawOrders.length, validList.length)) : 0;

    const totalGrossSpendIdr = validList.reduce((s, x) => s + (x.order.grossAmountIdr || 0), 0);
    const totalNetSpendIdr = validList.reduce((s, x) => s + (x.order.netAmountIdr || 0), 0);
    const totalDiscountIdr = Math.max(0, totalGrossSpendIdr - totalNetSpendIdr);
    const realizedRevenueIdr = totalNetSpendIdr;

    const lastOrderMs = validList[0]?.orderMs ?? null;
    const daysSinceLastOrder =
      lastOrderMs !== null ? Math.max(0, Math.floor((nowMs - lastOrderMs) / 86400000)) : null;

    // Tier & Discount strictly for official B2B corporate customers (isCustomer === true)
    const tierInfo = comp.isCustomer
      ? getB2bLoyaltyTier(ordersCount, cfg)
      : {
          tier: 'Reguler' as LoyaltyTier,
          discountPercent: 0,
          nextTier: 'Copper' as LoyaltyTier,
          nextTierMinPurchases: 3,
          purchasesNeededForNextTier: 3,
        };

    const potentiallyInactive =
      comp.isCustomer &&
      daysSinceLastOrder !== null &&
      daysSinceLastOrder > Math.round(cycleDays * 0.67);

    const avgOrderValueIdr = ordersCount > 0 ? Math.round(totalNetSpendIdr / ordersCount) : null;

    return {
      companyId: comp.id,
      ptName: comp.ptName,
      brandName: comp.brandName,
      city: comp.city,
      province: comp.province || inferProvinceFromCity(comp.city),
      assignedStaff: comp.assignedStaff,
      customerSource: comp.customerSource || inferCustomerSourceFromLeadSource(comp.leadSource),
      isCustomer: comp.isCustomer,
      prospectStatus: normalizeB2bProspectStatus(comp.prospectStatus),
      ordersCount,
      excludedOrdersCount,
      discountPercent: tierInfo.discountPercent,
      nextTier: tierInfo.nextTier,
      nextTierMinPurchases: tierInfo.nextTierMinPurchases,
      purchasesNeededForNextTier: tierInfo.purchasesNeededForNextTier,
      totalGrossSpendIdr,
      totalDiscountIdr,
      totalNetSpendIdr,
      realizedRevenueIdr,
      avgOrderValueIdr,
      lastOrderMs,
      daysSinceLastOrder,
      tier: tierInfo.tier,
      potentiallyInactive,
      orders: validList.map((x) => x.order),
      allOrders: rawOrders,
    };
  });
}

export function computeLocationTrends(
  db: RuangrupaCrmDatabase,
  filters: {
    period: KpiPeriodPreset;
    customStart: string;
    customEnd: string;
    province: string;
    city: string;
    category: string;
    productId: string;
  },
  nowMs: number = Date.now()
): {
  rows: LocationTrendRow[];
  periodLabel: string;
  provinces: string[];
  cities: string[];
  categories: string[];
  totalCustomersInScope: number;
  totalOrdersInScope: number;
  totalRevenueInScope: number;
} {
  const { startMs, endMs, prevStartMs, prevEndMs, periodLabel } = resolvePeriodWindow(
    filters.period,
    filters.customStart,
    filters.customEnd,
    db.b2bCompanies,
    nowMs
  );

  const productCatById = new Map<number, string>();
  const productCatByName = new Map<string, string>();
  for (const p of db.products) {
    productCatById.set(p.id, p.category);
    productCatByName.set(p.name.toLowerCase(), p.category);
  }

  // Strictly DKI Jakarta areas only (outside-Jakarta areas excluded)
  const allJakartaCompanies = db.b2bCompanies.filter(
    (c) => !c.isArchived && isJakartaCity(c.city)
  );
  const provinces = ['DKI Jakarta'];
  const cities = [...JAKARTA_AREAS];
  const categories = Array.from(new Set(db.products.map((p) => p.category))).sort();

  const scopedCompanies = allJakartaCompanies.filter((c) => {
    const normalizedCity = normalizeJakartaCity(c.city);
    if (!normalizedCity) return false;
    if (filters.province !== 'ALL' && filters.province !== 'DKI Jakarta') return false;
    if (filters.city !== 'ALL' && normalizedCity !== filters.city) return false;
    return true;
  });

  const validOrders = deduplicateSuccessfulOrders(scopedCompanies, nowMs).filter(({ order }) => {
    if (filters.productId !== 'ALL' && String(order.productId || '') !== filters.productId) {
      return false;
    }
    const cat =
      (order.productId ? productCatById.get(order.productId) : undefined) ||
      productCatByName.get(order.productName.toLowerCase()) ||
      'Lainnya';
    if (filters.category !== 'ALL' && cat !== filters.category) return false;
    return true;
  });

  const byLocMap = new Map<
    string,
    {
      province: string;
      city: string;
      companies: B2bCompany[];
      currOrders: Array<{ buyerKey: string; netAmountIdr: number; items: Array<{ productName: string; qty: number; category: string }> }>;
      prevOrders: Array<{ buyerKey: string; netAmountIdr: number }>;
      storefrontCustomers: Set<string>;
    }
  >();

  // Pre-seed canonical Jakarta regions matching active city filter
  for (const area of JAKARTA_AREAS) {
    if (filters.province !== 'ALL' && filters.province !== 'DKI Jakarta') continue;
    if (filters.city !== 'ALL' && filters.city !== area) continue;
    const key = `DKI Jakarta::${area}`;
    byLocMap.set(key, {
      province: 'DKI Jakarta',
      city: area,
      companies: [],
      currOrders: [],
      prevOrders: [],
      storefrontCustomers: new Set<string>(),
    });
  }

  for (const c of scopedCompanies) {
    const area = normalizeJakartaCity(c.city);
    if (!area) continue;
    const key = `DKI Jakarta::${area}`;
    const entry = byLocMap.get(key);
    if (entry) {
      entry.companies.push(c);
    }
  }

  for (const item of validOrders) {
    const area = normalizeJakartaCity(item.company.city);
    if (!area) continue;
    const key = `DKI Jakarta::${area}`;
    const entry = byLocMap.get(key);
    if (!entry) continue;
    const cat =
      (item.order.productId ? productCatById.get(item.order.productId) : undefined) ||
      productCatByName.get(item.order.productName.toLowerCase()) ||
      'Furniture & Interior';
    if (item.orderMs >= startMs && item.orderMs <= endMs) {
      entry.currOrders.push({
        buyerKey: `b2b:${item.company.id}`,
        netAmountIdr: item.order.netAmountIdr,
        items: [{ productName: item.order.productName, qty: item.order.qty, category: cat }],
      });
    } else if (item.orderMs >= prevStartMs && item.orderMs <= prevEndMs) {
      entry.prevOrders.push({
        buyerKey: `b2b:${item.company.id}`,
        netAmountIdr: item.order.netAmountIdr,
      });
    }
  }

  // Also include completed paid Jakarta storefront orders
  for (const sOrder of db.orders || []) {
    if (!isCompletedPaidOrder(sOrder)) continue;
    const area = normalizeJakartaCity(sOrder.city);
    if (!area) continue;
    if (filters.province !== 'ALL' && filters.province !== 'DKI Jakarta') continue;
    if (filters.city !== 'ALL' && area !== filters.city) continue;

    const matchingItems = (sOrder.items || []).filter((li) => {
      if (filters.productId !== 'ALL' && String(li.productId) !== filters.productId) return false;
      const cat =
        productCatById.get(li.productId) ||
        productCatByName.get(li.name.toLowerCase()) ||
        'Furnitur';
      if (filters.category !== 'ALL' && cat !== filters.category) return false;
      return true;
    });
    if (matchingItems.length === 0) continue;

    const key = `DKI Jakarta::${area}`;
    const entry = byLocMap.get(key);
    if (!entry) continue;
    const oMs = parseCrmDateMs(sOrder.createdAt, sOrder.createdAtMs, nowMs);
    const buyerKey = `store:${(sOrder.customerUsername || sOrder.customerPhone || sOrder.customerName).toLowerCase()}`;
    entry.storefrontCustomers.add(buyerKey);

    const effectiveNet =
      filters.productId === 'ALL' && filters.category === 'ALL'
        ? sOrder.totalAmount
        : matchingItems.reduce((s, li) => s + li.unitPrice * li.qty, 0);

    if (oMs >= startMs && oMs <= endMs) {
      entry.currOrders.push({
        buyerKey,
        netAmountIdr: effectiveNet,
        items: matchingItems.map((li) => ({
          productName: li.name,
          qty: li.qty,
          category:
            productCatById.get(li.productId) ||
            productCatByName.get(li.name.toLowerCase()) ||
            'Furnitur',
        })),
      });
    } else if (oMs >= prevStartMs && oMs <= prevEndMs) {
      entry.prevOrders.push({
        buyerKey,
        netAmountIdr: effectiveNet,
      });
    }
  }

  const cycleDays = 180;
  const rows: LocationTrendRow[] = [];

  for (const [locationKey, entry] of byLocMap.entries()) {
    const buyersCurr = new Map<string, number>();
    const prodUnits = new Map<string, number>();
    const catUnits = new Map<string, number>();
    let totalRevenueIdr = 0;

    for (const ord of entry.currOrders) {
      buyersCurr.set(ord.buyerKey, (buyersCurr.get(ord.buyerKey) || 0) + 1);
      totalRevenueIdr += ord.netAmountIdr;
      for (const li of ord.items) {
        prodUnits.set(li.productName, (prodUnits.get(li.productName) || 0) + li.qty);
        catUnits.set(li.category, (catUnits.get(li.category) || 0) + li.qty);
      }
    }

    const prevRevenueIdr = entry.prevOrders.reduce((s, x) => s + x.netAmountIdr, 0);
    const uniqueBuyers = buyersCurr.size;
    const successfulOrdersCount = entry.currOrders.length;
    const repeatBuyers = Array.from(buyersCurr.values()).filter((cnt) => cnt > 1).length;

    const initialCustomers = entry.companies.filter((c) => {
      const cMs = parseCrmDateMs(c.createdAt, c.createdAtMs, nowMs);
      return c.isCustomer && cMs < startMs;
    });
    const newCustomers = entry.companies.filter((c) => {
      const cMs = parseCrmDateMs(c.createdAt, c.createdAtMs, nowMs);
      return c.isCustomer && cMs >= startMs && cMs <= endMs;
    }).length;
    const activeEndCustomers = entry.companies.filter((c) => {
      if (!c.isCustomer) return false;
      const compOrders = (c.orders || []).filter((o) => isCompletedPaidOrder(o));
      if (compOrders.length === 0) return true;
      const latestMs = Math.max(
        ...compOrders.map((o) => parseCrmDateMs(o.orderDate || o.createdAt, o.orderDateMs, nowMs))
      );
      return endMs - latestMs <= cycleDays * 86400000;
    }).length;

    const retentionRatePct =
      initialCustomers.length > 0
        ? Math.min(
            100,
            Math.max(
              0,
              Math.round(((activeEndCustomers - newCustomers) / initialCustomers.length) * 1000) / 10
            )
          )
        : null;

    const sortedProds = Array.from(prodUnits.entries()).sort((a, b) => b[1] - a[1]);
    const sortedCats = Array.from(catUnits.entries()).sort((a, b) => b[1] - a[1]);

    const customersCount = entry.companies.length + entry.storefrontCustomers.size;

    rows.push({
      locationKey,
      province: entry.province,
      city: entry.city,
      customersCount,
      uniqueBuyers,
      successfulOrdersCount,
      prevOrdersCount: entry.prevOrders.length,
      totalRevenueIdr,
      prevRevenueIdr,
      revenueDeltaPct:
        prevRevenueIdr > 0
          ? Math.round(((totalRevenueIdr - prevRevenueIdr) / prevRevenueIdr) * 1000) / 10
          : null,
      purchaseFrequency:
        uniqueBuyers > 0 ? Math.round((successfulOrdersCount / uniqueBuyers) * 100) / 100 : null,
      repeatPurchaseRatePct:
        uniqueBuyers > 0 ? Math.round((repeatBuyers / uniqueBuyers) * 1000) / 10 : null,
      retentionRatePct,
      averageOrderValueIdr:
        successfulOrdersCount > 0 ? Math.round(totalRevenueIdr / successfulOrdersCount) : null,
      topProductName: sortedProds[0]?.[0] || 'Belum ada data',
      topProductUnits: sortedProds[0]?.[1] || 0,
      favoriteCategory: sortedCats[0]?.[0] || 'Belum ada data',
    });
  }

  rows.sort((a, b) => b.totalRevenueIdr - a.totalRevenueIdr || b.customersCount - a.customersCount);

  return {
    rows,
    periodLabel,
    provinces,
    cities,
    categories,
    totalCustomersInScope: rows.reduce((s, r) => s + r.customersCount, 0),
    totalOrdersInScope: rows.reduce((s, r) => s + r.successfulOrdersCount, 0),
    totalRevenueInScope: rows.reduce((s, r) => s + r.totalRevenueIdr, 0),
  };
}

export function evaluateEarlyWarnings(
  db: RuangrupaCrmDatabase,
  nowMs: number = Date.now()
): {
  warnings: EvaluatedWarningItem[];
  countsBySeverity: Record<EarlyWarningSeverity, number>;
} {
  const th: EarlyWarningThresholdConfig =
    db.earlyWarningThresholds || DEFAULT_EARLY_WARNING_THRESHOLDS;
  const profiles = computeCustomerLoyaltyProfiles(db, nowMs);
  const savedCaseByKey = new Map<string, EarlyWarningCaseRecord>(
    (db.earlyWarningCases || []).map((c) => [c.alertKey, c])
  );
  const compById = new Map(db.b2bCompanies.map((c) => [c.id, c]));
  const warnings: EvaluatedWarningItem[] = [];

  const todayStr = new Date(nowMs).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const makeItem = (
    alertKey: string,
    companyId: number,
    companyName: string,
    issueType: string,
    decliningIndicator: string,
    prevValue: string,
    currValue: string,
    pctChange: number | null,
    severity: EarlyWarningSeverity,
    recommendedAction: string
  ): EvaluatedWarningItem => {
    const saved = savedCaseByKey.get(alertKey);
    const comp = compById.get(companyId);
    const activityHistory = (comp?.activities || []).slice(0, 5).map((a) => ({
      date: a.createdAt,
      summary: a.summary,
      channel: a.channel,
    }));
    return {
      alertKey,
      companyId,
      companyName,
      issueType,
      decliningIndicator,
      prevValue,
      currValue,
      pctChange,
      severity,
      recommendedAction,
      alertDate: saved?.alertDate || todayStr,
      alertDateMs: saved?.alertDateMs || nowMs,
      handlingStatus: saved?.handlingStatus || 'Baru',
      handlingNotes: saved?.handlingNotes || '',
      updatedBy: saved?.updatedBy,
      activityHistory,
    };
  };

  for (const p of profiles) {
    const comp = compById.get(p.companyId);
    if (!comp) continue;

    if (
      (p.tier === 'Gold' || p.tier === 'Silver') &&
      p.daysSinceLastOrder !== null &&
      p.daysSinceLastOrder >= th.loyalInactivityDays
    ) {
      warnings.push(
        makeItem(
          `loyal-inactive:${p.companyId}`,
          p.companyId,
          p.ptName,
          'Pelanggan Loyal Mulai Tidak Aktif',
          `Hari sejak transaksi terakhir (Tier ${p.tier})`,
          `< ${th.loyalInactivityDays} hari`,
          `${p.daysSinceLastOrder} hari`,
          Math.round(((p.daysSinceLastOrder - th.loyalInactivityDays) / th.loyalInactivityDays) * 100),
          p.daysSinceLastOrder >= th.furnitureInactivityDays ? 'Critical' : 'Warning',
          `Jadwalkan follow-up konsultan senior & informasikan diskon loyalitas ${p.tier} (${p.discountPercent}%).`
        )
      );
    } else if (
      p.isCustomer &&
      p.daysSinceLastOrder !== null &&
      p.daysSinceLastOrder >= th.furnitureInactivityDays
    ) {
      warnings.push(
        makeItem(
          `cycle-inactivity:${p.companyId}`,
          p.companyId,
          p.ptName,
          'Melewati Siklus Pembelian Tanpa Repeat Order',
          'Siklus tidak aktif pembelian',
          `< ${th.furnitureInactivityDays} hari`,
          `${p.daysSinceLastOrder} hari`,
          Math.round(((p.daysSinceLastOrder - th.furnitureInactivityDays) / th.furnitureInactivityDays) * 100),
          'Warning',
          'Kirim penawaran furniture baru atau jadwalkan konsultasi ulang.'
        )
      );
    }

    const currStart = nowMs - 90 * 86400000;
    const prevStart = currStart - 90 * 86400000;
    const validOrders = (comp.isCustomer ? comp.orders || [] : []).filter((o) =>
      isCompletedPaidOrder(o)
    );
    const currCount = validOrders.filter((o) => o.orderDateMs >= currStart).length;
    const prevCount = validOrders.filter(
      (o) => o.orderDateMs >= prevStart && o.orderDateMs < currStart
    ).length;
    if (prevCount >= 2 && currCount < prevCount) {
      const dropPct = Math.round(((prevCount - currCount) / prevCount) * 100);
      if (dropPct >= th.frequencyDropPct) {
        warnings.push(
          makeItem(
            `freq-drop:${p.companyId}`,
            p.companyId,
            p.ptName,
            'Penurunan Frekuensi Pembelian (90 Hari)',
            'Jumlah transaksi per 90 hari',
            `${prevCount} transaksi`,
            `${currCount} transaksi`,
            -dropPct,
            dropPct >= 50 ? 'Critical' : 'Warning',
            'Hubungi PIC pembelian untuk meninjau kebutuhan proyek kuartal berjalan.'
          )
        );
      }
    }

    if (p.isCustomer) {
      const latestActMs =
        comp.activities.length > 0
          ? Math.max(...comp.activities.map((a) => parseCrmDateMs(a.createdAt, undefined, nowMs)))
          : comp.createdAtMs || 0;
      const daysNoAct = Math.floor((nowMs - latestActMs) / 86400000);
      if (daysNoAct >= 60 && comp.activities.length > 0) {
        warnings.push(
          makeItem(
            `activity-drop:${p.companyId}`,
            p.companyId,
            p.ptName,
            'Penurunan Aktivitas Komunikasi Pelanggan',
            'Jarak komunikasi terakhir tim',
            '< 60 hari',
            `${daysNoAct} hari`,
            null,
            'Informasi',
            'Jadwalkan follow-up rutin atau kirim pembaruan portofolio furniture.'
          )
        );
      }
    }
  }

  const campaigns = db.emailCampaigns || [];
  if (campaigns.length >= 2) {
    const sortedCamps = [...campaigns].sort((a, b) => b.sentAtMs - a.sentAtMs);
    const latest = sortedCamps[0];
    const prev = sortedCamps[1];
    if (
      latest.trackingSupported &&
      prev.trackingSupported &&
      latest.sentCount > 0 &&
      prev.sentCount > 0
    ) {
      const prevOpen = (prev.openedCount / prev.sentCount) * 100;
      const currOpen = (latest.openedCount / latest.sentCount) * 100;
      if (prevOpen > 0 && prevOpen - currOpen >= th.emailOpenDropPct) {
        warnings.push(
          makeItem(
            `email-open-drop:${latest.id}`,
            0,
            'Seluruh Segmen Email',
            'Penurunan Engagement Email Kampanye',
            'Email Open Rate',
            `${prevOpen.toFixed(1)}%`,
            `${currOpen.toFixed(1)}%`,
            Math.round(((currOpen - prevOpen) / prevOpen) * 100),
            'Warning',
            'Evaluasi subjek email, segmentasi tier, dan waktu pengiriman kampanye berikutnya.'
          )
        );
      }
    }
  }

  const openComplaints = (db.customerComplaints || []).filter((c) => c.status !== 'Selesai');
  if (openComplaints.length > 0) {
    const compGrouped = new Map<number, CustomerComplaintRecord[]>();
    for (const c of openComplaints) {
      const arr = compGrouped.get(c.companyId) || [];
      arr.push(c);
      compGrouped.set(c.companyId, arr);
    }
    for (const [companyId, tickets] of compGrouped.entries()) {
      warnings.push(
        makeItem(
          `complaint-open:${companyId}`,
          companyId,
          tickets[0].ptName,
          'Keluhan Pelanggan Membutuhkan Penyelesaian',
          'Tiket keluhan aktif',
          '0 tiket terbuka',
          `${tickets.length} tiket (${tickets[0].category})`,
          null,
          tickets.length >= 2 ? 'Critical' : 'Warning',
          'Prioritaskan eskalasi penyelesaian keluhan agar tidak memicu churn.'
        )
      );
    }
  }

  const severityRank: Record<EarlyWarningSeverity, number> = {
    Critical: 0,
    Warning: 1,
    Informasi: 2,
  };
  warnings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const countsBySeverity: Record<EarlyWarningSeverity, number> = {
    Informasi: warnings.filter((w) => w.severity === 'Informasi').length,
    Warning: warnings.filter((w) => w.severity === 'Warning').length,
    Critical: warnings.filter((w) => w.severity === 'Critical').length,
  };

  return { warnings, countsBySeverity };
}

export interface KpiTablesCollection {
  newCustomersRows: Array<{
    companyId: number;
    ptName: string;
    city: string;
    customerSource: CustomerSource;
    approvedDate: string;
    assignedStaff: string;
    estimatedValueIdr: number;
  }>;
  successfulOrdersRows: Array<{
    companyId: number;
    orderNumber: string;
    ptName: string;
    productName: string;
    qty: number;
    orderDate: string;
    paymentStatus: string;
  }>;
  netRevenueRows: Array<{
    companyId: number;
    orderNumber: string;
    ptName: string;
    grossAmountIdr: number;
    discountPercent: number;
    discountAmountIdr: number;
    netAmountIdr: number;
    createdBy: string;
  }>;
  repeatOrderRows: Array<{
    companyId: number;
    ptName: string;
    tier: LoyaltyTier;
    ordersCount: number;
    statusLabel: 'Repeat Order (>1x)' | '1x Transaksi';
    lastOrderDate: string;
    totalNetIdr: number;
  }>;
  aovRows: Array<{
    companyId: number;
    orderNumber: string;
    ptName: string;
    netAmountIdr: number;
    benchmarkAovIdr: number;
    varianceIdr: number;
    categoryLabel: 'Di Atas AOV' | 'Di Bawah / Sama AOV';
  }>;
  csatRows: Array<{
    id: number;
    ptName: string;
    surveyDate: string;
    csatScore: number;
    npsScore: number;
    cesScore: number;
    comment: string;
  }>;
}

export interface FullCrmKpiSuite {
  periodLabel: string;
  segmentLabel: string;
  startMs: number;
  endMs: number;
  activeCustomersCount: number;
  realizedRevenueIdr: number;
  /** Strictly 6 main CRM KPIs with simple transparent formulas */
  mainKpis: KpiMetricResult[];
  /** Distinct table datasets for each of the 6 CRM KPIs */
  kpiTables: KpiTablesCollection;
  tierDistribution: Array<{ tier: LoyaltyTier; discountPercent: number; count: number; pct: number }>;
  sourceDistribution: Array<{ source: CustomerSource; count: number; revenueIdr: number }>;
  trendSeries: Array<{
    label: string;
    newCustomers: number;
    ordersCount: number;
    revenueIdr: number;
  }>;
  loyaltyProfiles: CustomerLoyaltyProfile[];
}

function fmtPct(v: number | null): string {
  return v === null ? 'Belum ada data' : `${v.toFixed(1)}%`;
}

function fmtCount(v: number | null, suffix = ''): string {
  return v === null ? 'Belum ada data' : `${v.toLocaleString('id-ID')}${suffix ? ` ${suffix}` : ''}`;
}

/**
 * Sistem KPI CRM Sederhana — hanya menggunakan 6 KPI utama dengan rumus sederhana & data riil CRM.
 */
export function computeFullCrmKpiSuite(
  db: RuangrupaCrmDatabase,
  options: {
    period: KpiPeriodPreset;
    customStart: string;
    customEnd: string;
    segment: 'ALL' | LoyaltyTier | CustomerSource;
  },
  nowMs: number = Date.now()
): FullCrmKpiSuite {
  const profiles = computeCustomerLoyaltyProfiles(db, nowMs);
  const profileById = new Map(profiles.map((p) => [p.companyId, p]));

  const tierList: LoyaltyTier[] = ['Gold', 'Silver', 'Copper', 'Reguler'];

  const filteredCompanies = db.b2bCompanies.filter((c) => {
    if (c.isArchived) return false;
    if (options.segment === 'ALL') return true;
    if (tierList.includes(options.segment as LoyaltyTier)) {
      return profileById.get(c.id)?.tier === options.segment;
    }
    const src = c.customerSource || inferCustomerSourceFromLeadSource(c.leadSource);
    return src === options.segment;
  });

  const { startMs, endMs, prevStartMs, prevEndMs, periodLabel } = resolvePeriodWindow(
    options.period,
    options.customStart,
    options.customEnd,
    filteredCompanies,
    nowMs
  );

  const scopedIds = new Set(filteredCompanies.map((c) => c.id));
  const validOrders = deduplicateSuccessfulOrders(filteredCompanies, nowMs);

  const currOrders = validOrders.filter((o) => o.orderMs >= startMs && o.orderMs <= endMs);
  const prevOrders = validOrders.filter((o) => o.orderMs >= prevStartMs && o.orderMs <= prevEndMs);

  const calcSixMetrics = (wStart: number, wEnd: number, ordersInWin: typeof currOrders) => {
    // 1. Pelanggan Baru B2B
    const newCusts = filteredCompanies.filter((c) => {
      if (!c.isCustomer) return false;
      const cMs = parseCrmDateMs(c.approvedAt || c.createdAt, c.approvedAtMs || c.createdAtMs, nowMs);
      return cMs >= wStart && cMs <= wEnd;
    });

    // 2. Transaksi Berhasil & 3. Total Pendapatan Bersih & 4. Repeat Order Rate & 5. AOV
    const ordersByBuyer = new Map<number, number>();
    let totalNet = 0;
    for (const row of ordersInWin) {
      totalNet += row.order.netAmountIdr;
      ordersByBuyer.set(row.company.id, (ordersByBuyer.get(row.company.id) || 0) + 1);
    }

    const ordersCount = ordersInWin.length;
    const uniqueBuyers = ordersByBuyer.size;
    const repeatBuyers = Array.from(ordersByBuyer.values()).filter((cnt) => cnt > 1).length;
    const repeatRatePct = uniqueBuyers > 0 ? (repeatBuyers / uniqueBuyers) * 100 : null;
    const aovIdr = ordersCount > 0 ? totalNet / ordersCount : null;

    // 6. Skor Kepuasan (CSAT)
    const surveysInWin = (db.customerSurveys || []).filter(
      (s: CustomerSurveyRecord) =>
        (scopedIds.has(s.companyId) || (options.segment === 'ALL' && s.companyId === 0)) &&
        s.surveyDateMs >= wStart &&
        s.surveyDateMs <= wEnd
    );
    const csatSum = surveysInWin.reduce((s, x) => s + x.csatScore, 0);
    const csatAvg = surveysInWin.length > 0 ? csatSum / surveysInWin.length : null;

    return {
      newCusts,
      newCustsCount: newCusts.length,
      ordersCount,
      totalNet,
      uniqueBuyers,
      repeatBuyers,
      repeatRatePct,
      aovIdr,
      surveysInWin,
      surveysCount: surveysInWin.length,
      csatSum,
      csatAvg,
    };
  };

  const currWin = calcSixMetrics(startMs, endMs, currOrders);
  const prevWin = calcSixMetrics(prevStartMs, prevEndMs, prevOrders);

  const makeMetric = (
    partial: Omit<
      KpiMetricResult,
      | 'displayValue'
      | 'prevDisplayValue'
      | 'deltaValue'
      | 'deltaLabel'
      | 'trendDirection'
      | 'periodLabel'
    > & { formatFn: (v: number | null) => string }
  ): KpiMetricResult => {
    const delta =
      partial.value !== null && partial.prevValue !== null ? partial.value - partial.prevValue : null;
    let trendDirection: 'up' | 'down' | 'neutral' = 'neutral';
    let deltaLabel = 'Belum ada pembanding';
    if (delta !== null) {
      if (Math.abs(delta) < 0.01) {
        trendDirection = 'neutral';
        deltaLabel = 'Stabil (0)';
      } else {
        trendDirection = delta > 0 ? 'up' : 'down';
        const sign = delta > 0 ? '+' : '';
        if (partial.unit === 'IDR') {
          deltaLabel = `${sign}${formatIdr(Math.round(delta))}`;
        } else if (partial.unit === '%') {
          deltaLabel = `${sign}${delta.toFixed(1)} pp`;
        } else if (partial.unit === 'skor') {
          deltaLabel = `${sign}${delta.toFixed(2)} skor`;
        } else {
          deltaLabel = `${sign}${Math.round(delta)} ${partial.unit}`;
        }
      }
    }
    return {
      key: partial.key,
      label: partial.label,
      category: partial.category,
      value: partial.value,
      displayValue: partial.formatFn(partial.value),
      unit: partial.unit,
      prevValue: partial.prevValue,
      prevDisplayValue: partial.formatFn(partial.prevValue),
      deltaValue: delta,
      deltaLabel,
      trendDirection,
      higherIsBetter: partial.higherIsBetter,
      sampleSize: partial.sampleSize,
      formula: partial.formula,
      calculationDetail: partial.calculationDetail,
      dataSource: partial.dataSource,
      periodLabel,
      limitationNote: partial.limitationNote,
    };
  };

  const m1NewCustomers = makeMetric({
    key: 'new_customers',
    label: '1. Pelanggan Baru B2B',
    category: 'Pertumbuhan Klien',
    value: currWin.newCustsCount,
    prevValue: prevWin.newCustsCount,
    unit: 'pelanggan',
    higherIsBetter: true,
    sampleSize: filteredCompanies.filter((c) => c.isCustomer).length,
    formula: 'Jumlah perusahaan B2B resmi (isCustomer) yang disetujui dalam periode',
    calculationDetail: `${currWin.newCustsCount} perusahaan disetujui pada periode aktif`,
    dataSource: 'b2bCompanies (isCustomer = true)',
    formatFn: (v) => fmtCount(v, 'PT'),
  });

  const m2SuccessfulOrders = makeMetric({
    key: 'successful_orders',
    label: '2. Transaksi Berhasil',
    category: 'Volume Penjualan',
    value: currWin.ordersCount,
    prevValue: prevWin.ordersCount,
    unit: 'transaksi',
    higherIsBetter: true,
    sampleSize: currWin.ordersCount,
    formula: 'Jumlah transaksi dibayar & selesai (bukan Dibatalkan / Menunggu Pembayaran)',
    calculationDetail: `${currWin.ordersCount} transaksi sah tercatat`,
    dataSource: 'b2bCompanies[].orders',
    formatFn: (v) => fmtCount(v, 'transaksi'),
  });

  const m3TotalRevenue = makeMetric({
    key: 'total_net_revenue',
    label: '3. Total Pendapatan Bersih',
    category: 'Pendapatan',
    value: currWin.totalNet,
    prevValue: prevWin.totalNet,
    unit: 'IDR',
    higherIsBetter: true,
    sampleSize: currWin.ordersCount,
    formula: 'Total (Harga Produk − Diskon) dari seluruh transaksi berhasil',
    calculationDetail: `Akumulasi ${currWin.ordersCount} transaksi = ${formatIdr(currWin.totalNet)}`,
    dataSource: 'b2bCompanies[].orders.netAmountIdr',
    formatFn: (v) => (v === null ? 'Belum ada data' : formatIdr(Math.round(v))),
  });

  const m4RepeatOrderRate = makeMetric({
    key: 'repeat_order_rate',
    label: '4. Repeat Order Rate',
    category: 'Loyalitas B2B',
    value: currWin.repeatRatePct,
    prevValue: prevWin.repeatRatePct,
    unit: '%',
    higherIsBetter: true,
    sampleSize: currWin.uniqueBuyers,
    formula: '(Jumlah pelanggan beli > 1x ÷ Total pelanggan pembeli) × 100%',
    calculationDetail:
      currWin.uniqueBuyers > 0
        ? `(${currWin.repeatBuyers} ÷ ${currWin.uniqueBuyers}) × 100% = ${currWin.repeatRatePct?.toFixed(1)}%`
        : 'Belum ada pelanggan pembeli pada periode ini',
    dataSource: 'b2bCompanies[].orders',
    formatFn: fmtPct,
  });

  const m5AverageOrderValue = makeMetric({
    key: 'average_order_value',
    label: '5. Rata-rata Nilai Transaksi',
    category: 'Nilai Pesanan',
    value: currWin.aovIdr,
    prevValue: prevWin.aovIdr,
    unit: 'IDR',
    higherIsBetter: true,
    sampleSize: currWin.ordersCount,
    formula: 'Total Pendapatan Bersih ÷ Jumlah Transaksi Berhasil',
    calculationDetail:
      currWin.ordersCount > 0
        ? `${formatIdr(currWin.totalNet)} ÷ ${currWin.ordersCount} = ${formatIdr(Math.round(currWin.aovIdr || 0))}`
        : 'Belum ada transaksi berhasil pada periode ini',
    dataSource: 'b2bCompanies[].orders',
    formatFn: (v) => (v === null ? 'Belum ada data' : formatIdr(Math.round(v))),
  });

  const m6Csat = makeMetric({
    key: 'csat',
    label: '6. Skor Kepuasan (CSAT)',
    category: 'Kepuasan Pelanggan',
    value: currWin.csatAvg,
    prevValue: prevWin.csatAvg,
    unit: 'skor',
    higherIsBetter: true,
    sampleSize: currWin.surveysCount,
    formula: 'Total skor survei (1–5) ÷ Jumlah respons survei',
    calculationDetail:
      currWin.surveysCount > 0
        ? `${currWin.csatSum} ÷ ${currWin.surveysCount} = ${currWin.csatAvg?.toFixed(2)} / 5`
        : 'Belum ada respons survei pada periode ini',
    dataSource: 'customerSurveys',
    limitationNote: currWin.surveysCount === 0 ? 'Belum ada survei pelanggan pada periode terpilih.' : undefined,
    formatFn: (v) => (v === null ? 'Belum ada data' : `${v.toFixed(2)} / 5`),
  });

  // Build 6 distinct KPI tables from current filtered window data
  const sortedCurrOrders = currOrders.slice().sort((a, b) => b.orderMs - a.orderMs);
  const benchmarkAovIdr = Math.round(currWin.aovIdr || 0);

  const buyerStatsMap = new Map<
    number,
    {
      company: B2bCompany;
      ordersCount: number;
      lastOrderMs: number;
      lastOrderDate: string;
      totalNetIdr: number;
    }
  >();
  for (const row of sortedCurrOrders) {
    const prev = buyerStatsMap.get(row.company.id);
    if (!prev) {
      buyerStatsMap.set(row.company.id, {
        company: row.company,
        ordersCount: 1,
        lastOrderMs: row.orderMs,
        lastOrderDate: row.order.orderDate || row.order.createdAt,
        totalNetIdr: row.order.netAmountIdr,
      });
    } else {
      prev.ordersCount += 1;
      prev.totalNetIdr += row.order.netAmountIdr;
      if (row.orderMs > prev.lastOrderMs) {
        prev.lastOrderMs = row.orderMs;
        prev.lastOrderDate = row.order.orderDate || row.order.createdAt;
      }
    }
  }

  const kpiTables: KpiTablesCollection = {
    newCustomersRows: currWin.newCusts
      .slice()
      .sort(
        (a, b) =>
          parseCrmDateMs(b.approvedAt || b.createdAt, b.approvedAtMs || b.createdAtMs, nowMs) -
          parseCrmDateMs(a.approvedAt || a.createdAt, a.approvedAtMs || a.createdAtMs, nowMs)
      )
      .map((c) => ({
        companyId: c.id,
        ptName: c.ptName,
        city: c.city,
        customerSource: c.customerSource || inferCustomerSourceFromLeadSource(c.leadSource),
        approvedDate: c.approvedAt || c.convertedAt || c.createdAt,
        assignedStaff: c.assignedStaff,
        estimatedValueIdr: c.discountedValueIdr ?? c.estimatedValueIdr ?? 0,
      })),
    successfulOrdersRows: sortedCurrOrders.map(({ company, order }) => ({
      companyId: company.id,
      orderNumber: order.orderNumber,
      ptName: company.ptName,
      productName: order.productName,
      qty: order.qty,
      orderDate: order.orderDate || order.createdAt,
      paymentStatus: order.paymentStatus,
    })),
    netRevenueRows: sortedCurrOrders.map(({ company, order }) => ({
      companyId: company.id,
      orderNumber: order.orderNumber,
      ptName: company.ptName,
      grossAmountIdr: order.grossAmountIdr,
      discountPercent: order.discountPercent || 0,
      discountAmountIdr: Math.max(0, (order.grossAmountIdr || 0) - (order.netAmountIdr || 0)),
      netAmountIdr: order.netAmountIdr,
      createdBy: order.createdBy || company.assignedStaff,
    })),
    repeatOrderRows: Array.from(buyerStatsMap.values())
      .sort((a, b) => b.ordersCount - a.ordersCount || b.totalNetIdr - a.totalNetIdr)
      .map((entry) => ({
        companyId: entry.company.id,
        ptName: entry.company.ptName,
        tier: profileById.get(entry.company.id)?.tier || 'Reguler',
        ordersCount: entry.ordersCount,
        statusLabel: entry.ordersCount > 1 ? 'Repeat Order (>1x)' : '1x Transaksi',
        lastOrderDate: entry.lastOrderDate,
        totalNetIdr: entry.totalNetIdr,
      })),
    aovRows: sortedCurrOrders
      .slice()
      .sort((a, b) => b.order.netAmountIdr - a.order.netAmountIdr)
      .map(({ company, order }) => {
        const varianceIdr = order.netAmountIdr - benchmarkAovIdr;
        return {
          companyId: company.id,
          orderNumber: order.orderNumber,
          ptName: company.ptName,
          netAmountIdr: order.netAmountIdr,
          benchmarkAovIdr,
          varianceIdr,
          categoryLabel: order.netAmountIdr > benchmarkAovIdr ? 'Di Atas AOV' : 'Di Bawah / Sama AOV',
        };
      }),
    csatRows: currWin.surveysInWin
      .slice()
      .sort((a, b) => b.surveyDateMs - a.surveyDateMs)
      .map((s) => ({
        id: s.id,
        ptName: s.ptName,
        surveyDate: s.surveyDate,
        csatScore: s.csatScore,
        npsScore: s.npsScore,
        cesScore: s.cesScore,
        comment: s.comment || '-',
      })),
  };

  const scopedProfiles = profiles.filter((p) => scopedIds.has(p.companyId));
  const cfgRules = db.loyaltyConfig?.tierRules || DEFAULT_LOYALTY_CONFIG.tierRules;
  const discountMap = new Map<LoyaltyTier, number>(
    cfgRules.map((r) => [r.tier, r.discountPercent])
  );

  const tierDistribution = tierList.map((tier) => {
    const officialProfiles = scopedProfiles.filter((p) => p.isCustomer);
    const count = officialProfiles.filter((p) => p.tier === tier).length;
    return {
      tier,
      discountPercent: discountMap.get(tier) ?? getB2bLoyaltyTier(tier === 'Gold' ? 15 : tier === 'Silver' ? 7 : tier === 'Copper' ? 3 : 0).discountPercent,
      count,
      pct: officialProfiles.length > 0 ? Math.round((count / officialProfiles.length) * 1000) / 10 : 0,
    };
  });

  const sourceDistribution = CUSTOMER_SOURCES.map((source) => {
    const matched = filteredCompanies.filter(
      (c) => (c.customerSource || inferCustomerSourceFromLeadSource(c.leadSource)) === source
    );
    const revenueIdr = matched.reduce(
      (sum, c) =>
        sum +
        (c.isCustomer ? c.orders || [] : [])
          .filter((o) => isCompletedPaidOrder(o))
          .reduce((os, o) => os + o.netAmountIdr, 0),
      0
    );
    return { source, count: matched.length, revenueIdr };
  }).filter((s) => s.count > 0 || s.source === 'Belum Diketahui');

  const bucketsCount = 6;
  const bucketSpan = Math.max(86400000, Math.floor((endMs - startMs) / bucketsCount));
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const trendSeries = Array.from({ length: bucketsCount }, (_, idx) => {
    const bStart = startMs + idx * bucketSpan;
    const bEnd = idx === bucketsCount - 1 ? endMs : bStart + bucketSpan - 1;
    const d = new Date(bEnd);
    const label = `${d.getDate()} ${months[d.getMonth()]}`;
    const bOrders = currOrders.filter((o) => o.orderMs >= bStart && o.orderMs <= bEnd);
    const bCusts = filteredCompanies.filter((c) => {
      if (!c.isCustomer) return false;
      const cMs = parseCrmDateMs(c.approvedAt || c.createdAt, c.approvedAtMs || c.createdAtMs, nowMs);
      return cMs >= bStart && cMs <= bEnd;
    }).length;
    const rev = bOrders.reduce((s, o) => s + o.order.netAmountIdr, 0);
    return {
      label,
      newCustomers: bCusts,
      ordersCount: bOrders.length,
      revenueIdr: rev,
    };
  });

  return {
    periodLabel,
    segmentLabel: options.segment === 'ALL' ? 'Semua Segmen Pelanggan' : options.segment,
    startMs,
    endMs,
    activeCustomersCount: filteredCompanies.filter((c) => c.isCustomer).length,
    realizedRevenueIdr: currWin.totalNet,
    mainKpis: [
      m1NewCustomers,
      m2SuccessfulOrders,
      m3TotalRevenue,
      m4RepeatOrderRate,
      m5AverageOrderValue,
      m6Csat,
    ],
    kpiTables,
    tierDistribution,
    sourceDistribution,
    trendSeries,
    loyaltyProfiles: scopedProfiles,
  };
}

// =============================================================================
// EMPLOYEE SALES KPI, PRO-RATED PACE, RANKING, AUDIT & RETAIL INTELLIGENCE
// =============================================================================

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function getJakartaDateParts(ms: number): {
  year: number;
  month: number;
  day: number;
  daysInMonth: number;
  monthKey: string;
  label: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const y = Number(parts.find((p) => p.type === 'year')?.value || new Date(ms).getFullYear());
  const m = Number(parts.find((p) => p.type === 'month')?.value || new Date(ms).getMonth() + 1);
  const d = Number(parts.find((p) => p.type === 'day')?.value || new Date(ms).getDate());
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthKey = `${y}-${String(m).padStart(2, '0')}`;
  const label = `${MONTH_SHORT_ID[Math.max(0, Math.min(11, m - 1))]} ${String(y).slice(-2)}`;
  return { year: y, month: m, day: Math.min(daysInMonth, Math.max(1, d)), daysInMonth, monthKey, label };
}

function buildMonthKey(year: number, month: number): { monthKey: string; label: string; year: number; month: number } {
  let y = year;
  let m = month;
  while (m <= 0) {
    m += 12;
    y -= 1;
  }
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return {
    year: y,
    month: m,
    monthKey: `${y}-${String(m).padStart(2, '0')}`,
    label: `${MONTH_SHORT_ID[m - 1]} ${String(y).slice(-2)}`,
  };
}

function calcSafePctChange(curr: number, prev: number): number | null {
  if (!Number.isFinite(prev) || prev <= 0) return null;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

export function resolveEmployeeMonthlyRevenueTarget(
  db: RuangrupaCrmDatabase,
  user?: Pick<RegisteredUser, 'monthlyRevenueTargetIdr'>
): { targetIdr: number; sourceNote: string } {
  const userTarget = Number(user?.monthlyRevenueTargetIdr);
  if (Number.isFinite(userTarget) && userTarget > 0) {
    return { targetIdr: Math.round(userTarget), sourceNote: 'Target khusus akun karyawan di database' };
  }
  const settingsTarget = Number(db.settings?.employeeMonthlyRevenueTargetIdr);
  if (Number.isFinite(settingsTarget) && settingsTarget > 0) {
    return { targetIdr: Math.round(settingsTarget), sourceNote: 'Pengaturan target perusahaan di database' };
  }
  return {
    targetIdr: EMPLOYEE_MONTHLY_REVENUE_TARGET_IDR,
    sourceNote: 'Ketentuan aktif perusahaan (Rp30.000.000/bulan)',
  };
}

interface CleanSalesTransaction {
  source: 'B2B' | 'Toko';
  orderNumber: string;
  companyId: number | null;
  entityName: string;
  productId: number | null;
  productName: string;
  qty: number;
  grossIdr: number;
  netIdr: number;
  orderMs: number;
  monthKey: string;
  dateLabel: string;
  ownerIdentifier: string | null;
}

function extractCleanSalesTransactions(
  db: RuangrupaCrmDatabase,
  nowMs: number = Date.now()
): {
  transactions: CleanSalesTransaction[];
  rawRecordsCount: number;
  excludedCount: number;
} {
  const staffUsers = (db.users || []).filter((u) => u.role === 'staff');
  const staffByLower = new Map(staffUsers.map((u) => [u.identifier.toLowerCase(), u.identifier]));
  const seenKeys = new Set<string>();
  const transactions: CleanSalesTransaction[] = [];
  let rawRecordsCount = 0;
  let excludedCount = 0;

  for (const comp of db.b2bCompanies || []) {
    if (comp.isArchived || !comp.isCustomer) continue;
    for (const ord of comp.orders || []) {
      rawRecordsCount += 1;
      const dedupeKey = `B2B:${ord.orderNumber || `${comp.id}-${ord.id}`}`;
      if (!isCompletedPaidOrder(ord) || seenKeys.has(dedupeKey)) {
        excludedCount += 1;
        continue;
      }
      const netIdr = Math.round(Number(ord.netAmountIdr) || 0);
      if (netIdr <= 0 || (Number(ord.qty) || 0) <= 0) {
        excludedCount += 1;
        continue;
      }
      seenKeys.add(dedupeKey);
      const oMs = parseCrmDateMs(ord.orderDate || ord.createdAt, ord.orderDateMs, nowMs);
      const { monthKey } = getJakartaDateParts(oMs);

      const creatorLower = (ord.createdBy || '').trim().toLowerCase();
      const assignedLower = (comp.assignedStaff || '').trim().toLowerCase();
      const ownerIdentifier =
        staffByLower.get(creatorLower) || staffByLower.get(assignedLower) || null;

      transactions.push({
        source: 'B2B',
        orderNumber: ord.orderNumber || `B2B-${comp.id}-${ord.id}`,
        companyId: comp.id,
        entityName: comp.ptName,
        productId: ord.productId ?? null,
        productName: ord.productName,
        qty: Math.max(1, Math.round(Number(ord.qty) || 1)),
        grossIdr: Math.max(netIdr, Math.round(Number(ord.grossAmountIdr) || netIdr)),
        netIdr,
        orderMs: oMs,
        monthKey,
        dateLabel: ord.orderDate || ord.createdAt,
        ownerIdentifier,
      });
    }
  }

  for (const sOrd of db.orders || []) {
    rawRecordsCount += 1;
    const dedupeKey = `STORE:${sOrd.orderNumber}`;
    if (!isCompletedPaidOrder(sOrd) || seenKeys.has(dedupeKey)) {
      excludedCount += 1;
      continue;
    }
    const itemsNet = Math.max(0, Math.round(Number(sOrd.totalAmount) || 0) - Math.max(0, Number(sOrd.shippingFee) || 0));
    if (itemsNet <= 0) {
      excludedCount += 1;
      continue;
    }
    seenKeys.add(dedupeKey);
    const oMs = parseCrmDateMs(sOrd.createdAt, sOrd.createdAtMs, nowMs);
    const { monthKey } = getJakartaDateParts(oMs);
    const totalQty = (sOrd.items || []).reduce((s, it) => s + Math.max(1, Number(it.qty) || 1), 0) || 1;

    transactions.push({
      source: 'Toko',
      orderNumber: sOrd.orderNumber,
      companyId: null,
      entityName: sOrd.customerName,
      productId: sOrd.items?.[0]?.productId ?? null,
      productName: sOrd.items?.map((i) => i.name).join(', ') || 'Pesanan Toko',
      qty: totalQty,
      grossIdr: Math.round(Number(sOrd.subtotalAmount) || itemsNet),
      netIdr: itemsNet,
      orderMs: oMs,
      monthKey,
      dateLabel: sOrd.createdAt,
      ownerIdentifier: null,
    });
  }

  return { transactions, rawRecordsCount, excludedCount };
}

function resolveEmployeeStatus(achievementPct: number): EmployeeEwsStatus {
  if (achievementPct >= 100) return 'Achieved';
  if (achievementPct >= 75) return 'Warning';
  return 'Critical';
}

function resolveProRatedPerformanceStatus(params: {
  isOngoingMonth: boolean;
  actualIdr: number;
  fullTargetIdr: number;
  proRatedTargetIdr: number;
  daysElapsed: number;
  daysInMonth: number;
  periodLabel: string;
}): {
  statusLabel: EmployeePerformanceStatusLabel;
  ewsStatus: EmployeeEwsStatus;
  reason: string;
} {
  const { isOngoingMonth, actualIdr, fullTargetIdr, proRatedTargetIdr, daysElapsed, daysInMonth, periodLabel } = params;
  const fullPct = fullTargetIdr > 0 ? (actualIdr / fullTargetIdr) * 100 : 0;

  if (!isOngoingMonth) {
    if (fullPct >= 100) {
      return {
        statusLabel: 'Target Tercapai',
        ewsStatus: 'Achieved',
        reason: `Penjualan ${periodLabel} mencapai ${fullPct.toFixed(1)}% dari target ${formatIdr(fullTargetIdr)}.`,
      };
    }
    if (fullPct >= 75) {
      return {
        statusLabel: 'Sedang Berjalan',
        ewsStatus: 'Warning',
        reason: `Realisasi ${fullPct.toFixed(1)}% (${formatIdr(actualIdr)}), mendekati target ${formatIdr(fullTargetIdr)}.`,
      };
    }
    return {
      statusLabel: 'Perlu Perhatian',
      ewsStatus: 'Critical',
      reason: `Realisasi ${fullPct.toFixed(1)}% (${formatIdr(actualIdr)}), di bawah 75% target ${formatIdr(fullTargetIdr)}.`,
    };
  }

  if (actualIdr >= fullTargetIdr) {
    return {
      statusLabel: 'Target Tercapai',
      ewsStatus: 'Achieved',
      reason: `Target penuh bulan ini (${formatIdr(fullTargetIdr)}) sudah tercapai (${fullPct.toFixed(1)}%).`,
    };
  }

  const pacePct = proRatedTargetIdr > 0 ? (actualIdr / proRatedTargetIdr) * 100 : 100;
  if (pacePct >= 100) {
    return {
      statusLabel: 'Sedang Berjalan',
      ewsStatus: 'Achieved',
      reason: `Sesuai laju hari ke-${daysElapsed}/${daysInMonth}: ${formatIdr(actualIdr)} melampaui target progres ${formatIdr(proRatedTargetIdr)}.`,
    };
  }
  if (pacePct >= 75) {
    return {
      statusLabel: 'Sedang Berjalan',
      ewsStatus: 'Warning',
      reason: `Masih sesuai laju hari ke-${daysElapsed}/${daysInMonth} (${pacePct.toFixed(0)}% dari ekspektasi progres ${formatIdr(proRatedTargetIdr)}).`,
    };
  }

  return {
    statusLabel: 'Perlu Perhatian',
    ewsStatus: 'Critical',
    reason: `Laju hari ke-${daysElapsed}/${daysInMonth}: realisasi ${formatIdr(actualIdr)} tertinggal dari target progres ${formatIdr(proRatedTargetIdr)} (bulan belum berakhir).`,
  };
}

/**
 * Evaluasi Lengkap Kinerja & Peringkat Karyawan (Single Source of Truth)
 * - Perbandingan adil terhadap progres tanggal berjalan (pro-rated pace)
 * - MoM, 3 Bulan (Total 3 Bln / Total Target 3 Bln), YTD, YoY jujur
 * - Deteksi penurunan berulang (3 bulan vs 3 bulan sebelumnya)
 */
export function computeEmployeeSalesKpiSummary(
  db: RuangrupaCrmDatabase,
  periodKey: EmployeeKpiPeriodKey = 'current_month',
  nowMs: number = Date.now()
): EmployeeSalesKpiSummary {
  const ref = getJakartaDateParts(nowMs);
  const { targetIdr: defaultTargetIdr, sourceNote: defaultTargetNote } =
    resolveEmployeeMonthlyRevenueTarget(db);

  // Build 24 months ending on ref.month (index 23 = current month, 11 = same month last year)
  const months24 = Array.from({ length: 24 }, (_, idx) => {
    const offset = 23 - idx;
    return buildMonthKey(ref.year, ref.month - offset);
  });
  const monthIdx24 = new Map(months24.map((m, i) => [m.monthKey, i]));

  const staffUsers = (db.users || []).filter((u) => u.role === 'staff');
  const rev24ByStaff = new Map<string, number[]>();
  const ord24ByStaff = new Map<string, number[]>();
  const companyRev24 = new Array<number>(24).fill(0);
  const companyOrd24 = new Array<number>(24).fill(0);

  for (const u of staffUsers) {
    rev24ByStaff.set(u.identifier, new Array<number>(24).fill(0));
    ord24ByStaff.set(u.identifier, new Array<number>(24).fill(0));
  }

  const { transactions } = extractCleanSalesTransactions(db, nowMs);
  for (const tx of transactions) {
    const idx = monthIdx24.get(tx.monthKey);
    if (idx === undefined) continue;
    companyRev24[idx] += tx.netIdr;
    companyOrd24[idx] += 1;

    if (tx.ownerIdentifier) {
      const rArr = rev24ByStaff.get(tx.ownerIdentifier);
      const oArr = ord24ByStaff.get(tx.ownerIdentifier);
      if (rArr && oArr) {
        rArr[idx] += tx.netIdr;
        oArr[idx] += 1;
      }
    }
  }

  const activeProspectsByStaff = new Map<string, number>();
  for (const comp of db.b2bCompanies || []) {
    if (comp.isArchived || comp.isCustomer) continue;
    const status = normalizeB2bProspectStatus(comp.prospectStatus);
    if (status === 'Reject') continue;
    const key = (comp.assignedStaff || '').trim().toLowerCase();
    if (!key) continue;
    activeProspectsByStaff.set(key, (activeProspectsByStaff.get(key) || 0) + 1);
  }

  const currentMonthLabel = months24[23].label;
  const prevMonthLabel = months24[22].label;
  const last3Label = `${months24[21].label}–${months24[23].label}`;
  const periodLabel =
    periodKey === 'current_month'
      ? `Bulan Berjalan (${currentMonthLabel})`
      : periodKey === 'last_full_month'
      ? `Bulan Penuh Terakhir (${prevMonthLabel})`
      : periodKey === 'rolling_3m'
      ? `3 Bulan Terakhir (${last3Label})`
      : `Tahunan Jan–${currentMonthLabel} (YTD)`;

  const monthProgressPct = Math.round((ref.day / ref.daysInMonth) * 1000) / 10;

  const rawRows: EmployeeSalesKpiRow[] = staffUsers.map((u) => {
    const { targetIdr: empMonthlyTarget } = resolveEmployeeMonthlyRevenueTarget(db, u);
    const rev24 = rev24ByStaff.get(u.identifier) || new Array<number>(24).fill(0);
    const ord24 = ord24ByStaff.get(u.identifier) || new Array<number>(24).fill(0);

    // 12-month history (indices 12..23)
    const rev12 = rev24.slice(12);
    const ord12 = ord24.slice(12);
    const months12 = months24.slice(12);

    const empProRatedMonthTarget = Math.round((empMonthlyTarget * ref.day) / ref.daysInMonth);

    const monthlyHistory: EmployeeMonthlyRevenuePoint[] = months12.map((b, i) => {
      const rev = rev12[i];
      const pct = empMonthlyTarget > 0 ? Math.round((rev / empMonthlyTarget) * 1000) / 10 : 0;
      const momDeltaPct = i > 0 ? calcSafePctChange(rev, rev12[i - 1]) : null;
      const isOngoing = i === 11;
      const paceCheck = resolveProRatedPerformanceStatus({
        isOngoingMonth: isOngoing,
        actualIdr: rev,
        fullTargetIdr: empMonthlyTarget,
        proRatedTargetIdr: empProRatedMonthTarget,
        daysElapsed: ref.day,
        daysInMonth: ref.daysInMonth,
        periodLabel: b.label,
      });
      return {
        monthKey: b.monthKey,
        label: b.label,
        revenueIdr: rev,
        ordersCount: ord12[i],
        targetPct: pct,
        status: isOngoing ? paceCheck.ewsStatus : resolveEmployeeStatus(pct),
        momDeltaPct,
      };
    });

    const currRev = rev24[23];
    const prevRev = rev24[22];
    const currOrders = ord24[23];
    const prevOrders = ord24[22];

    const momDiffIdr = currRev - prevRev;
    const momChangePct = calcSafePctChange(currRev, prevRev);

    // 3-Month Analysis (Total 3 Months Sales / Total 3 Months Target)
    const rolling3mSalesIdr = rev24[21] + rev24[22] + rev24[23];
    const rolling3mOrders = ord24[21] + ord24[22] + ord24[23];
    const rolling3mTargetIdr = empMonthlyTarget * 3;
    const rolling3mAchievementPct =
      rolling3mTargetIdr > 0
        ? Math.round((rolling3mSalesIdr / rolling3mTargetIdr) * 1000) / 10
        : 0;
    const rolling3mAvgSalesIdr = Math.round(rolling3mSalesIdr / 3);
    const prior3mSalesIdr = rev24[18] + rev24[19] + rev24[20];
    const rolling3mChangePct = calcSafePctChange(rolling3mSalesIdr, prior3mSalesIdr);

    // YTD Sales (January of current ref.year up to ref.month)
    const ytdSliceStart = 24 - ref.month;
    const ytdSalesIdr = rev24.slice(ytdSliceStart).reduce((s, v) => s + v, 0);
    const ytdOrdersCount = ord24.slice(ytdSliceStart).reduce((s, v) => s + v, 0);
    const ytdTargetIdr = empMonthlyTarget * ref.month;
    const ytdAchievementPct =
      ytdTargetIdr > 0 ? Math.round((ytdSalesIdr / ytdTargetIdr) * 1000) / 10 : 0;

    // Selected Period Metrics
    let periodSalesIdr = currRev;
    let periodOrdersCount = currOrders;
    let periodTargetIdr = empMonthlyTarget;
    let proRatedTargetIdr = empProRatedMonthTarget;
    let priorYearSamePeriodSales = rev24[11];

    if (periodKey === 'last_full_month') {
      periodSalesIdr = prevRev;
      periodOrdersCount = prevOrders;
      periodTargetIdr = empMonthlyTarget;
      proRatedTargetIdr = empMonthlyTarget;
      priorYearSamePeriodSales = rev24[10];
    } else if (periodKey === 'rolling_3m') {
      periodSalesIdr = rolling3mSalesIdr;
      periodOrdersCount = rolling3mOrders;
      periodTargetIdr = rolling3mTargetIdr;
      proRatedTargetIdr = empMonthlyTarget * 2 + empProRatedMonthTarget;
      priorYearSamePeriodSales = rev24[9] + rev24[10] + rev24[11];
    } else if (periodKey === 'ytd') {
      periodSalesIdr = ytdSalesIdr;
      periodOrdersCount = ytdOrdersCount;
      periodTargetIdr = ytdTargetIdr;
      proRatedTargetIdr = empMonthlyTarget * Math.max(0, ref.month - 1) + empProRatedMonthTarget;
      const prevYearYtdStart = Math.max(0, ytdSliceStart - 12);
      priorYearSamePeriodSales = rev24.slice(prevYearYtdStart, ytdSliceStart).reduce((s, v) => s + v, 0);
    }

    const achievementPct =
      periodTargetIdr > 0 ? Math.round((periodSalesIdr / periodTargetIdr) * 1000) / 10 : 0;
    const proRatedAchievementPct =
      proRatedTargetIdr > 0 ? Math.round((periodSalesIdr / proRatedTargetIdr) * 1000) / 10 : 0;
    const varianceIdr = periodSalesIdr - periodTargetIdr;
    const proRatedVarianceIdr = periodSalesIdr - proRatedTargetIdr;

    const yoyChangePct = calcSafePctChange(periodSalesIdr, priorYearSamePeriodSales);
    const yoyComparisonNote =
      yoyChangePct !== null
        ? `${yoyChangePct >= 0 ? '+' : ''}${yoyChangePct.toFixed(1)}% vs periode sama tahun lalu (${formatIdr(priorYearSamePeriodSales)})`
        : 'Data tahun sebelumnya belum tersedia untuk perbandingan YoY.';

    const isOngoingSelected = periodKey === 'current_month';
    const evaluated = resolveProRatedPerformanceStatus({
      isOngoingMonth: isOngoingSelected,
      actualIdr: periodSalesIdr,
      fullTargetIdr: periodTargetIdr,
      proRatedTargetIdr,
      daysElapsed: ref.day,
      daysInMonth: ref.daysInMonth,
      periodLabel,
    });

    // Sustained decline analysis using full closed months if current month < 15 days elapsed
    const useClosedWindow = ref.day < 15;
    const wCurr = useClosedWindow ? rev24.slice(20, 23) : rev24.slice(21, 24); // [Sep,Okt,Nov] vs [Jun,Jul,Agu]
    const wPrior = useClosedWindow ? rev24.slice(17, 20) : rev24.slice(18, 21);
    const wCurrSum = wCurr.reduce((s, v) => s + v, 0);
    const wPriorSum = wPrior.reduce((s, v) => s + v, 0);
    const nonZeroMonthsCount = rev12.filter((v) => v > 0).length;

    let repeatedDropsInWindow = 0;
    if (wCurr[1] < wCurr[0]) repeatedDropsInWindow += 1;
    if (wCurr[2] < wCurr[1]) repeatedDropsInWindow += 1;

    let sustainedDeclineDetected = false;
    let sustainedDeclineStatus = 'Stabil / Positif';
    let sustainedDeclineNote = 'Tidak terdeteksi penurunan berulang antar periode 3 bulan.';

    if (nonZeroMonthsCount < 4) {
      sustainedDeclineStatus = 'Analisis belum mencukupi';
      sustainedDeclineNote = `Baru tersedia ${nonZeroMonthsCount} bulan transaksi aktif (butuh min. 4–6 bulan untuk analisis tren penurunan).`;
    } else if (wPriorSum > 0 && wCurrSum < wPriorSum * 0.85 && repeatedDropsInWindow >= 1) {
      const dropPct = Math.round(((wPriorSum - wCurrSum) / wPriorSum) * 1000) / 10;
      sustainedDeclineDetected = true;
      sustainedDeclineStatus = 'Penurunan Berkelanjutan';
      sustainedDeclineNote = `Total 3 bulan terakhir (${formatIdr(wCurrSum)}) turun ${dropPct.toFixed(1)}% vs 3 bulan sebelumnya (${formatIdr(wPriorSum)}).`;
    } else if (wCurr[2] < wCurr[1] && wCurr[1] < wCurr[0]) {
      sustainedDeclineDetected = true;
      sustainedDeclineStatus = 'Penurunan Beruntun';
      sustainedDeclineNote = `Penjualan turun beruntun selama 3 bulan (${formatIdr(wCurr[0])} → ${formatIdr(wCurr[1])} → ${formatIdr(wCurr[2])}).`;
    } else if (wPriorSum > 0 && wCurrSum >= wPriorSum * 1.05) {
      const gainPct = Math.round(((wCurrSum - wPriorSum) / wPriorSum) * 1000) / 10;
      sustainedDeclineStatus = 'Meningkat';
      sustainedDeclineNote = `Total 3 bulan terakhir (${formatIdr(wCurrSum)}) naik +${gainPct.toFixed(1)}% vs 3 bulan sebelumnya.`;
    }

    const totalRevenue12mIdr = rev12.reduce((s, v) => s + v, 0);
    const activeMonths12 = Math.max(1, nonZeroMonthsCount);
    const avgRevenue12mIdr = Math.round(totalRevenue12mIdr / 12);
    const avgOrderValueIdr = periodOrdersCount > 0 ? Math.round(periodSalesIdr / periodOrdersCount) : null;
    const activeProspectsCount = activeProspectsByStaff.get(u.identifier.toLowerCase()) || 0;

    // Trend indicator based on closed/valid comparison without fake +100%
    const refRecent = useClosedWindow ? prevRev : currRev;
    const refPrior = useClosedWindow ? rev24[21] : prevRev;
    const refPct = calcSafePctChange(refRecent, refPrior);
    let trendDirection: EmployeeEwsTrend = 'Stable';
    if (sustainedDeclineDetected || (refPct !== null && refPct <= -10)) {
      trendDirection = 'Trending Down';
    } else if ((refPct !== null && refPct >= 10) || (wPriorSum > 0 && wCurrSum >= wPriorSum * 1.1)) {
      trendDirection = 'Trending Up';
    }

    // Data-backed Indonesian recommendations
    const recommendations: string[] = [];
    if (evaluated.statusLabel === 'Perlu Perhatian') {
      recommendations.push(
        `Realisasi ${formatIdr(periodSalesIdr)} (${achievementPct.toFixed(1)}% target). Prioritaskan closing ${activeProspectsCount} prospek aktif di pipeline untuk mengejar selisih ${formatIdr(Math.max(0, periodTargetIdr - periodSalesIdr))}.`
      );
    } else if (evaluated.statusLabel === 'Sedang Berjalan') {
      recommendations.push(
        `Jaga konsistensi follow-up (${activeProspectsCount} prospek aktif) agar menutup target penuh ${formatIdr(periodTargetIdr)}.`
      );
    } else {
      recommendations.push(
        `Target tercapai (${achievementPct.toFixed(1)}%). Optimalkan upsell paket furnitur & repeat order klien B2B.`
      );
    }
    if (sustainedDeclineDetected) {
      recommendations.push(
        `Terdeteksi penurunan jangka menengah: ${sustainedDeclineNote} Evaluasi konversi penawaran & aktivitas follow-up bersama manajer.`
      );
    }
    if (activeProspectsCount === 0 && evaluated.statusLabel !== 'Target Tercapai') {
      recommendations.push(
        'Belum ada prospek aktif non-Reject yang ditugaskan — tambahkan prospek B2B baru di wilayah DKI Jakarta.'
      );
    }
    if (recommendations.length < 2) {
      recommendations.push(
        `Rata-rata nilai per transaksi: ${avgOrderValueIdr ? formatIdr(avgOrderValueIdr) : 'belum ada transaksi'} (rata-rata 12 bln: ${formatIdr(Math.round(totalRevenue12mIdr / activeMonths12))}/bln aktif).`
      );
    }

    return {
      rank: 0,
      userId: u.id,
      employeeCode: u.employeeCode || `EMP-${u.identifier}`,
      identifier: u.identifier,
      fullName: u.fullName,
      department: u.department || 'Konsultansi & Penjualan B2B',
      position: u.position || 'Konsultan Internal',
      statusAccount: u.status,
      periodSalesIdr,
      periodOrdersCount,
      periodTargetIdr,
      proRatedTargetIdr,
      achievementPct,
      proRatedAchievementPct,
      varianceIdr,
      proRatedVarianceIdr,
      momChangePct,
      momDiffIdr,
      prevMonthSalesIdr: prevRev,
      rolling3mSalesIdr,
      rolling3mTargetIdr,
      rolling3mAchievementPct,
      rolling3mAvgSalesIdr,
      prior3mSalesIdr,
      rolling3mChangePct,
      ytdSalesIdr,
      ytdTargetIdr,
      ytdAchievementPct,
      yoyChangePct,
      yoyComparisonNote,
      statusLabel: evaluated.statusLabel,
      statusReason: evaluated.reason,
      sustainedDeclineDetected,
      sustainedDeclineStatus,
      sustainedDeclineNote,
      activeProspectsCount,
      avgOrderValueIdr,
      avgRevenue12mIdr,
      totalRevenue12mIdr,
      trendDirection,
      monthlyHistory,
      recommendations,
    };
  });

  // Deterministic ranking: highest achievement % first -> highest sales -> alphabetical
  rawRows.sort(
    (a, b) =>
      b.achievementPct - a.achievementPct ||
      b.periodSalesIdr - a.periodSalesIdr ||
      a.fullName.localeCompare(b.fullName)
  );
  rawRows.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  const totalSalesIdr = rawRows.reduce((s, r) => s + r.periodSalesIdr, 0);
  const totalTargetIdr = rawRows.reduce((s, r) => s + r.periodTargetIdr, 0);
  const totalProRatedTargetIdr = rawRows.reduce((s, r) => s + r.proRatedTargetIdr, 0);
  const teamAchievementPct =
    totalTargetIdr > 0 ? Math.round((totalSalesIdr / totalTargetIdr) * 1000) / 10 : 0;
  const teamProRatedAchievementPct =
    totalProRatedTargetIdr > 0 ? Math.round((totalSalesIdr / totalProRatedTargetIdr) * 1000) / 10 : 0;
  const teamVarianceIdr = totalSalesIdr - totalTargetIdr;

  const currTeamMonth = companyRev24[23];
  const prevTeamMonth = companyRev24[22];
  const prevPeriodSalesIdr =
    periodKey === 'current_month'
      ? prevTeamMonth
      : periodKey === 'last_full_month'
      ? companyRev24[21]
      : periodKey === 'rolling_3m'
      ? companyRev24[18] + companyRev24[19] + companyRev24[20]
      : companyRev24.slice(Math.max(0, 24 - ref.month - 12), 24 - ref.month).reduce((s, v) => s + v, 0);

  const momTeamChangePct = calcSafePctChange(currTeamMonth, prevTeamMonth);

  const rolling3mTeamSalesIdr = rawRows.reduce((s, r) => s + r.rolling3mSalesIdr, 0);
  const rolling3mTeamTargetIdr = rawRows.reduce((s, r) => s + r.rolling3mTargetIdr, 0);
  const rolling3mTeamPct =
    rolling3mTeamTargetIdr > 0
      ? Math.round((rolling3mTeamSalesIdr / rolling3mTeamTargetIdr) * 1000) / 10
      : 0;

  const ytdTeamSalesIdr = rawRows.reduce((s, r) => s + r.ytdSalesIdr, 0);
  const ytdTeamTargetIdr = rawRows.reduce((s, r) => s + r.ytdTargetIdr, 0);
  const ytdTeamPct =
    ytdTeamTargetIdr > 0 ? Math.round((ytdTeamSalesIdr / ytdTeamTargetIdr) * 1000) / 10 : 0;

  const prevYearPeriodTeam =
    periodKey === 'current_month'
      ? companyRev24[11]
      : periodKey === 'last_full_month'
      ? companyRev24[10]
      : periodKey === 'rolling_3m'
      ? companyRev24[9] + companyRev24[10] + companyRev24[11]
      : companyRev24.slice(Math.max(0, 24 - ref.month - 12), 24 - ref.month).reduce((s, v) => s + v, 0);

  const yoyTeamChangePct = calcSafePctChange(totalSalesIdr, prevYearPeriodTeam);
  const yoyTeamNote =
    yoyTeamChangePct !== null
      ? `${yoyTeamChangePct >= 0 ? '+' : ''}${yoyTeamChangePct.toFixed(1)}% vs periode sama tahun lalu`
      : 'Data tahun sebelumnya belum tersedia (YoY belum dapat dihitung).';

  const company12MonthTrend = months24.slice(12).map((m, idx) => ({
    monthKey: m.monthKey,
    label: m.label,
    revenueIdr: companyRev24[12 + idx],
    targetTotalIdr: defaultTargetIdr * Math.max(1, rawRows.length),
    ordersCount: companyOrd24[12 + idx],
  }));

  return {
    periodKey,
    periodLabel,
    currentMonthKey: ref.monthKey,
    currentMonthLabel,
    prevMonthLabel,
    daysElapsedInCurrentMonth: ref.day,
    totalDaysInCurrentMonth: ref.daysInMonth,
    monthProgressPct,
    targetPerEmployeeIdr: defaultTargetIdr,
    targetSourceNote: defaultTargetNote,
    totalSalesIdr,
    totalTargetIdr,
    totalProRatedTargetIdr,
    teamAchievementPct,
    teamProRatedAchievementPct,
    teamVarianceIdr,
    prevPeriodSalesIdr,
    momTeamChangePct,
    rolling3mTeamSalesIdr,
    rolling3mTeamTargetIdr,
    rolling3mTeamPct,
    ytdTeamSalesIdr,
    ytdTeamTargetIdr,
    ytdTeamPct,
    yoyTeamChangePct,
    yoyTeamNote,
    achievedCount: rawRows.filter((r) => r.statusLabel === 'Target Tercapai').length,
    onTrackCount: rawRows.filter((r) => r.statusLabel === 'Sedang Berjalan').length,
    needsAttentionCount: rawRows.filter((r) => r.statusLabel === 'Perlu Perhatian').length,
    sustainedDeclineCount: rawRows.filter((r) => r.sustainedDeclineDetected).length,
    employees: rawRows,
    company12MonthTrend,
  };
}

/**
 * Early Warning Karyawan (Admin-Only) disinkronkan langsung dengan Engine KPI Pro-Rated & Penurunan 3-Bulan
 * agar tidak pernah ada angka atau status ganda yang bertentangan.
 */
export function evaluateEmployeeRevenueWarnings(
  db: RuangrupaCrmDatabase,
  nowMs: number = Date.now()
): CompanyEwsMonitoringSummary {
  const kpiSummary = computeEmployeeSalesKpiSummary(db, 'current_month', nowMs);

  const employees: EmployeeEwsReport[] = kpiSummary.employees.map((row) => {
    const monthlyHistory = row.monthlyHistory;
    const curr = monthlyHistory[11];
    const prev = monthlyHistory[10];

    let highestPoint = monthlyHistory[0];
    let lowestPoint = monthlyHistory[0];
    for (const pt of monthlyHistory) {
      if (pt.revenueIdr >= highestPoint.revenueIdr) highestPoint = pt;
      if (pt.revenueIdr <= lowestPoint.revenueIdr) lowestPoint = pt;
    }

    let consecutiveDeclineMonths = 0;
    for (let i = 11; i >= 1; i--) {
      if (monthlyHistory[i].revenueIdr < monthlyHistory[i - 1].revenueIdr) {
        consecutiveDeclineMonths += 1;
      } else {
        break;
      }
    }

    // Notice: if current month is early (daysElapsed < 15), do not treat partial month < prev full month as MoM failure
    const isDecliningMom =
      kpiSummary.daysElapsedInCurrentMonth >= 15 && curr.revenueIdr < prev.revenueIdr;
    const isAchievementDropping =
      kpiSummary.daysElapsedInCurrentMonth >= 15 && curr.targetPct < prev.targetPct;
    const isFarBelow12mAvg =
      kpiSummary.daysElapsedInCurrentMonth >= 15 &&
      row.avgRevenue12mIdr > 0 &&
      curr.revenueIdr < row.avgRevenue12mIdr * 0.75;

    const ewsStatus: EmployeeEwsStatus =
      row.statusLabel === 'Target Tercapai'
        ? 'Achieved'
        : row.statusLabel === 'Sedang Berjalan'
        ? 'Warning'
        : 'Critical';

    const activeWarnings: EmployeeDeclineWarning[] = [];
    if (row.statusLabel === 'Perlu Perhatian') {
      activeWarnings.push({
        id: `target-pace:${row.identifier}:${curr.monthKey}`,
        employeeIdentifier: row.identifier,
        employeeName: row.fullName,
        triggerType: 'TARGET_CRITICAL',
        severity: 'Critical',
        title: `Perlu Perhatian: Tertinggal Laju Target ${curr.label}`,
        detail: row.statusReason,
        monthLabel: curr.label,
      });
    }

    if (row.sustainedDeclineDetected) {
      activeWarnings.push({
        id: `sustained-drop:${row.identifier}:${curr.monthKey}`,
        employeeIdentifier: row.identifier,
        employeeName: row.fullName,
        triggerType: 'CONSECUTIVE_DROP',
        severity: 'Critical',
        title: row.sustainedDeclineStatus,
        detail: row.sustainedDeclineNote,
        monthLabel: curr.label,
      });
    } else if (isDecliningMom) {
      activeWarnings.push({
        id: `mom-drop:${row.identifier}:${curr.monthKey}`,
        employeeIdentifier: row.identifier,
        employeeName: row.fullName,
        triggerType: 'MOM_DROP',
        severity: 'Warning',
        title: `Pendapatan Menurun Dibanding ${prev.label}`,
        detail: `Turun ${formatIdr(Math.abs(row.momDiffIdr))} dari ${formatIdr(prev.revenueIdr)} menjadi ${formatIdr(curr.revenueIdr)}.`,
        monthLabel: curr.label,
      });
    }

    if (isFarBelow12mAvg) {
      activeWarnings.push({
        id: `below-avg:${row.identifier}:${curr.monthKey}`,
        employeeIdentifier: row.identifier,
        employeeName: row.fullName,
        triggerType: 'BELOW_AVG_12M',
        severity: 'Warning',
        title: 'Realisasi di Bawah Rata-rata 12 Bulan',
        detail: `Realisasi saat ini (${formatIdr(curr.revenueIdr)}) di bawah 75% rata-rata 12 bulan (${formatIdr(row.avgRevenue12mIdr)}).`,
        monthLabel: curr.label,
      });
    }

    // Closed historical warnings (indices 0..10) + active month warning if behind pace
    const warningHistory: EmployeeDeclineWarning[] = [];
    for (let i = 11; i >= 0; i--) {
      const pt = monthlyHistory[i];
      const isOngoing = i === 11;
      if (isOngoing) {
        if (row.statusLabel === 'Perlu Perhatian') {
          warningHistory.push({
            id: `hist-pace:${row.identifier}:${pt.monthKey}`,
            employeeIdentifier: row.identifier,
            employeeName: row.fullName,
            triggerType: 'TARGET_CRITICAL',
            severity: 'Critical',
            title: `Laju Tertinggal — ${pt.label} (${row.proRatedAchievementPct.toFixed(0)}% progres)`,
            detail: row.statusReason,
            monthLabel: pt.label,
          });
        }
        continue;
      }
      if (pt.status === 'Critical') {
        warningHistory.push({
          id: `hist-crit:${row.identifier}:${pt.monthKey}`,
          employeeIdentifier: row.identifier,
          employeeName: row.fullName,
          triggerType: 'TARGET_CRITICAL',
          severity: 'Critical',
          title: `Di Bawah Target — ${pt.label} (${pt.targetPct.toFixed(1)}%)`,
          detail: `Realisasi ${formatIdr(pt.revenueIdr)} dari target ${formatIdr(row.periodTargetIdr)} (${pt.ordersCount} transaksi).`,
          monthLabel: pt.label,
        });
      } else if (pt.status === 'Warning') {
        warningHistory.push({
          id: `hist-warn:${row.identifier}:${pt.monthKey}`,
          employeeIdentifier: row.identifier,
          employeeName: row.fullName,
          triggerType: 'TARGET_WARNING',
          severity: 'Warning',
          title: `Mendekati Target — ${pt.label} (${pt.targetPct.toFixed(1)}%)`,
          detail: `Realisasi ${formatIdr(pt.revenueIdr)} dari target ${formatIdr(row.periodTargetIdr)} (${pt.ordersCount} transaksi).`,
          monthLabel: pt.label,
        });
      }
      if (i > 0 && monthlyHistory[i].revenueIdr < monthlyHistory[i - 1].revenueIdr && monthlyHistory[i - 1].revenueIdr > 0) {
        const dropAmt = monthlyHistory[i - 1].revenueIdr - pt.revenueIdr;
        warningHistory.push({
          id: `hist-mom:${row.identifier}:${pt.monthKey}`,
          employeeIdentifier: row.identifier,
          employeeName: row.fullName,
          triggerType: 'MOM_DROP',
          severity: i >= 2 && monthlyHistory[i - 1].revenueIdr < monthlyHistory[i - 2].revenueIdr ? 'Critical' : 'Warning',
          title: `Penurunan MoM — ${pt.label}`,
          detail: `Turun ${formatIdr(dropAmt)} dibandingkan ${monthlyHistory[i - 1].label} (${formatIdr(monthlyHistory[i - 1].revenueIdr)}).`,
          monthLabel: pt.label,
        });
      }
    }

    return {
      userId: row.userId,
      employeeCode: row.employeeCode,
      identifier: row.identifier,
      fullName: row.fullName,
      department: row.department,
      position: row.position,
      statusAccount: row.statusAccount,
      targetRevenueIdr: row.periodTargetIdr,
      actualRevenueIdr: row.periodSalesIdr,
      prevMonthRevenueIdr: row.prevMonthSalesIdr,
      achievementPct: row.achievementPct,
      prevAchievementPct: prev.targetPct,
      ewsStatus,
      proRatedTargetIdr: row.proRatedTargetIdr,
      proRatedAchievementPct: row.proRatedAchievementPct,
      statusLabel: row.statusLabel,
      statusReason: row.statusReason,
      monthlyHistory,
      totalRevenue12mIdr: row.totalRevenue12mIdr,
      avgRevenue12mIdr: row.avgRevenue12mIdr,
      highestMonth: {
        monthKey: highestPoint.monthKey,
        label: highestPoint.label,
        revenueIdr: highestPoint.revenueIdr,
      },
      lowestMonth: {
        monthKey: lowestPoint.monthKey,
        label: lowestPoint.label,
        revenueIdr: lowestPoint.revenueIdr,
      },
      momDiffIdr: row.momDiffIdr,
      momChangePct: row.momChangePct,
      trendDirection: row.trendDirection,
      isDecliningMom,
      consecutiveDeclineMonths,
      isAchievementDropping,
      isFarBelow12mAvg,
      activeWarnings,
      warningHistory,
      recommendations: row.recommendations,
    };
  });

  // In EWS monitoring, surface employees needing attention first while preserving deterministic sort
  const statusOrder: Record<EmployeeEwsStatus, number> = { Critical: 0, Warning: 1, Achieved: 2 };
  employees.sort(
    (a, b) =>
      statusOrder[a.ewsStatus] - statusOrder[b.ewsStatus] ||
      a.achievementPct - b.achievementPct ||
      a.fullName.localeCompare(b.fullName)
  );

  const achievedCount = employees.filter((e) => e.ewsStatus === 'Achieved').length;
  const warningCount = employees.filter((e) => e.ewsStatus === 'Warning').length;
  const criticalCount = employees.filter((e) => e.ewsStatus === 'Critical').length;
  const belowTargetCount = warningCount + criticalCount;
  const totalCurrentMonthRevenueIdr = kpiSummary.totalSalesIdr;
  const avgEmployeeRevenueIdr =
    employees.length > 0 ? Math.round(totalCurrentMonthRevenueIdr / employees.length) : 0;

  const dashboardAlerts = employees
    .flatMap((e) => e.activeWarnings)
    .sort((a, b) => (a.severity === 'Critical' ? -1 : 1) - (b.severity === 'Critical' ? -1 : 1));

  return {
    currentMonthKey: kpiSummary.currentMonthKey,
    currentMonthLabel: kpiSummary.currentMonthLabel,
    prevMonthLabel: kpiSummary.prevMonthLabel,
    daysElapsed: kpiSummary.daysElapsedInCurrentMonth,
    daysInMonth: kpiSummary.totalDaysInCurrentMonth,
    targetPerEmployeeIdr: kpiSummary.targetPerEmployeeIdr,
    totalProRatedTargetIdr: kpiSummary.totalProRatedTargetIdr,
    totalEmployees: employees.length,
    achievedCount,
    belowTargetCount,
    warningCount,
    criticalCount,
    avgEmployeeRevenueIdr,
    totalCurrentMonthRevenueIdr,
    company12MonthTrend: kpiSummary.company12MonthTrend,
    dashboardAlerts,
    employees,
  };
}

// =============================================================================
// DATA QUALITY AUDIT & RECONCILIATION (INSPIRED BY VALIDATION.PY & QUALITY_CHECKS)
// =============================================================================

export function auditTransactionDataQuality(
  db: RuangrupaCrmDatabase,
  nowMs: number = Date.now()
): DataQualityAuditResult {
  const productIds = new Set((db.products || []).map((p) => p.id));
  const productNames = new Set((db.products || []).map((p) => p.name.trim().toLowerCase()));
  const staffMap = new Map(
    (db.users || []).filter((u) => u.role === 'staff').map((u) => [u.identifier.toLowerCase(), u])
  );
  const flaggedRecords: DataQualityFlaggedRecord[] = [];
  const counts: Record<string, number> = {
    'DQ-01': 0, // duplicate order no
    'DQ-02': 0, // canceled
    'DQ-03': 0, // unpaid / pending
    'DQ-04': 0, // zero/negative amount or qty
    'DQ-05': 0, // missing or unknown staff
    'DQ-06': 0, // orphan/unknown product
    'DQ-07': 0, // missing/future/unreasonable date
    'DQ-08': 0, // gross/discount/net mismatch or discount > 60%
    'DQ-09': 0, // staff assignment mismatch (order.createdBy !== company.assignedStaff) or inactive staff
    'DQ-10': 0, // customer target/non-Jakarta or prospect anomalies
  };

  const seenNumbers = new Map<string, string>();
  const pushFlag = (item: DataQualityFlaggedRecord) => {
    counts[item.ruleId] = (counts[item.ruleId] || 0) + 1;
    flaggedRecords.push(item);
  };

  const tomorrowMs = nowMs + 86400000;
  let totalRawRecords = 0;
  let rawDbValidNetRevenueIdr = 0;

  for (const comp of db.b2bCompanies || []) {
    if (comp.isArchived) continue;
    if (comp.isCustomer && !isJakartaCity(comp.city)) {
      pushFlag({
        id: `DQ10-LOC-${comp.id}`,
        ruleId: 'DQ-10',
        severity: 'Info',
        source: 'B2B',
        referenceNo: `COMP-${comp.id}`,
        entityName: comp.ptName,
        orderDate: comp.approvedAt || comp.createdAt,
        amountIdr: 0,
        reason: `Wilayah "${comp.city || '-'}" berada di luar cakupan DKI Jakarta (otomatis dikecualikan dari tren lokasi Jakarta).`,
        actionTaken: 'Dikecualikan dari analisis wilayah Jakarta',
      });
    }

    for (const ord of comp.orders || []) {
      totalRawRecords += 1;
      const refNo = ord.orderNumber || `B2B-${comp.id}-${ord.id}`;
      const dateStr = ord.orderDate || ord.createdAt || '-';
      const net = Number(ord.netAmountIdr) || 0;
      const gross = Number(ord.grossAmountIdr) || 0;
      const discPct = Number(ord.discountPercent) || 0;
      const qty = Number(ord.qty) || 0;

      // DQ-01: Duplicate order number
      const isDuplicate = seenNumbers.has(refNo);
      if (isDuplicate) {
        pushFlag({
          id: `DQ01-${comp.id}-${ord.id}`,
          ruleId: 'DQ-01',
          severity: 'Tinggi',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: `Nomor transaksi ganda (sudah muncul sebelumnya pada ${seenNumbers.get(refNo)}).`,
          actionTaken: 'Dihitung 1x (duplikat diisolasi dari total KPI)',
        });
      } else {
        seenNumbers.set(refNo, comp.ptName);
      }

      // DQ-02: Canceled
      if (ord.paymentStatus === 'Dibatalkan') {
        pushFlag({
          id: `DQ02-${comp.id}-${ord.id}`,
          ruleId: 'DQ-02',
          severity: 'Info',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: 'Transaksi berstatus Dibatalkan.',
          actionTaken: 'Dikecualikan dari penjualan bersih KPI & target karyawan',
        });
      }

      // DQ-03: Pending payment
      if (ord.paymentStatus === 'Menunggu Pembayaran') {
        pushFlag({
          id: `DQ03-${comp.id}-${ord.id}`,
          ruleId: 'DQ-03',
          severity: 'Info',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: 'Transaksi berstatus Menunggu Pembayaran (belum lunas/termin berjalan).',
          actionTaken: 'Belum dihitung ke realisasi penjualan bersih',
        });
      }

      // DQ-04: Empty / zero / negative amounts or qty
      if (net <= 0 || qty <= 0) {
        pushFlag({
          id: `DQ04-${comp.id}-${ord.id}`,
          ruleId: 'DQ-04',
          severity: 'Kritis',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: `Nilai penjualan (${formatIdr(net)}) atau kuantitas (${qty}) bernilai nol/negatif.`,
          actionTaken: 'Dikecualikan dari KPI penjualan',
        });
      }

      // DQ-05: Missing or unknown responsible staff
      const creatorKey = (ord.createdBy || '').trim().toLowerCase();
      const assignedKey = (comp.assignedStaff || '').trim().toLowerCase();
      if (!staffMap.has(creatorKey) && !staffMap.has(assignedKey)) {
        pushFlag({
          id: `DQ05-${comp.id}-${ord.id}`,
          ruleId: 'DQ-05',
          severity: 'Tinggi',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: `Staf penanggung jawab tidak dikenali (createdBy="${ord.createdBy || '-'}", PIC="${comp.assignedStaff || '-'}").`,
          actionTaken: 'Perlu penetapan staf valid agar tercatat di KPI karyawan',
        });
      } else if (
        creatorKey &&
        assignedKey &&
        creatorKey !== assignedKey &&
        staffMap.has(creatorKey) &&
        staffMap.has(assignedKey)
      ) {
        // DQ-09: Staff attribution mismatch
        pushFlag({
          id: `DQ09-${comp.id}-${ord.id}`,
          ruleId: 'DQ-09',
          severity: 'Sedang',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: `Pembuat transaksi (${ord.createdBy}) berbeda dengan PIC perusahaan (${comp.assignedStaff}).`,
          actionTaken: `KPI dikreditkan ke pembuat transaksi (${ord.createdBy})`,
        });
      }

      // DQ-06: Unknown product
      const prodMatch =
        (ord.productId && productIds.has(ord.productId)) ||
        productNames.has((ord.productName || '').trim().toLowerCase());
      if (!prodMatch) {
        pushFlag({
          id: `DQ06-${comp.id}-${ord.id}`,
          ruleId: 'DQ-06',
          severity: 'Sedang',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: `Produk "${ord.productName || '-'}" tidak cocok dengan katalog SKU resmi.`,
          actionTaken: 'Ditandai untuk sinkronisasi produk',
        });
      }

      // DQ-07: Missing or future date
      const parsedMs = parseCrmDateMs(ord.orderDate || ord.createdAt, ord.orderDateMs, -1);
      if (parsedMs <= 0 || parsedMs > tomorrowMs) {
        pushFlag({
          id: `DQ07-${comp.id}-${ord.id}`,
          ruleId: 'DQ-07',
          severity: 'Tinggi',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: parsedMs <= 0 ? 'Tanggal transaksi tidak valid atau kosong.' : 'Tanggal transaksi berada di masa depan.',
          actionTaken: 'Periksa tanggal faktur transaksi',
        });
      }

      // DQ-08: Gross vs discount vs net mismatch
      const expectedMinNet = Math.round(gross * (1 - Math.max(0, discPct) / 100));
      if (discPct < 0 || discPct > 60 || gross < net || (gross > 0 && Math.abs(expectedMinNet - net) > Math.max(5000, gross * 0.02))) {
        pushFlag({
          id: `DQ08-${comp.id}-${ord.id}`,
          ruleId: 'DQ-08',
          severity: 'Sedang',
          source: 'B2B',
          referenceNo: refNo,
          entityName: comp.ptName,
          orderDate: dateStr,
          amountIdr: net,
          reason: `Selisih bruto (${formatIdr(gross)}) dengan diskon ${discPct}% vs neto (${formatIdr(net)}).`,
          actionTaken: 'Ditandai untuk verifikasi nilai transaksi',
        });
      }

      if (comp.isCustomer && isCompletedPaidOrder(ord) && !isDuplicate && net > 0 && qty > 0) {
        rawDbValidNetRevenueIdr += net;
      }
    }
  }

  for (const sOrd of db.orders || []) {
    totalRawRecords += 1;
    const refNo = sOrd.orderNumber;
    const isDuplicate = seenNumbers.has(refNo);
    const itemsNet = Math.max(0, Math.round(Number(sOrd.totalAmount) || 0) - Math.max(0, Number(sOrd.shippingFee) || 0));
    if (isDuplicate) {
      pushFlag({
        id: `DQ01-STORE-${refNo}`,
        ruleId: 'DQ-01',
        severity: 'Tinggi',
        source: 'Toko',
        referenceNo: refNo,
        entityName: sOrd.customerName,
        orderDate: sOrd.createdAt,
        amountIdr: itemsNet,
        reason: 'Nomor pesanan toko terdeteksi ganda.',
        actionTaken: 'Dihitung 1x dalam agregasi penjualan',
      });
    } else {
      seenNumbers.set(refNo, sOrd.customerName);
    }

    if (sOrd.paymentStatus === 'Dibatalkan') {
      pushFlag({
        id: `DQ02-STORE-${refNo}`,
        ruleId: 'DQ-02',
        severity: 'Info',
        source: 'Toko',
        referenceNo: refNo,
        entityName: sOrd.customerName,
        orderDate: sOrd.createdAt,
        amountIdr: itemsNet,
        reason: 'Pesanan toko berstatus Dibatalkan.',
        actionTaken: 'Dikecualikan dari penjualan bersih KPI',
      });
    } else if (sOrd.paymentStatus === 'Menunggu Pembayaran') {
      pushFlag({
        id: `DQ03-STORE-${refNo}`,
        ruleId: 'DQ-03',
        severity: 'Info',
        source: 'Toko',
        referenceNo: refNo,
        entityName: sOrd.customerName,
        orderDate: sOrd.createdAt,
        amountIdr: itemsNet,
        reason: 'Pesanan toko menunggu konfirmasi pembayaran.',
        actionTaken: 'Belum dihitung ke realisasi penjualan bersih',
      });
    } else if (!isDuplicate && itemsNet > 0) {
      rawDbValidNetRevenueIdr += itemsNet;
    }
  }

  // Reconciliation check against clean ledger
  const { transactions } = extractCleanSalesTransactions(db, nowMs);
  const kpiEngineNetRevenueIdr = transactions.reduce((s, t) => s + t.netIdr, 0);
  const employeeAttributedNetRevenueIdr = transactions
    .filter((t) => Boolean(t.ownerIdentifier))
    .reduce((s, t) => s + t.netIdr, 0);
  const unattributedNetRevenueIdr = kpiEngineNetRevenueIdr - employeeAttributedNetRevenueIdr;
  const differenceIdr = Math.abs(rawDbValidNetRevenueIdr - kpiEngineNetRevenueIdr);
  const reconciliationPassed = differenceIdr <= 1;

  const checks: DataQualityCheckSummary[] = [
    {
      ruleId: 'DQ-01',
      title: 'Nomor Transaksi Ganda',
      category: 'Duplikasi',
      affectedCount: counts['DQ-01'],
      severity: 'Tinggi',
      status: counts['DQ-01'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Mendeteksi faktur atau nomor pesanan yang tercatat lebih dari sekali.',
    },
    {
      ruleId: 'DQ-02',
      title: 'Transaksi Dibatalkan',
      category: 'Status Transaksi',
      affectedCount: counts['DQ-02'],
      severity: 'Info',
      status: 'Bersih',
      description: 'Transaksi batal otomatis dikeluarkan agar tidak menggelembungkan KPI.',
    },
    {
      ruleId: 'DQ-03',
      title: 'Transaksi Belum Dibayar',
      category: 'Status Pembayaran',
      affectedCount: counts['DQ-03'],
      severity: 'Info',
      status: 'Bersih',
      description: 'Order Menunggu Pembayaran ditahan hingga status Lunas atau Termin aktif.',
    },
    {
      ruleId: 'DQ-04',
      title: 'Nominal / Qty Kosong atau Negatif',
      category: 'Integritas Nilai',
      affectedCount: counts['DQ-04'],
      severity: 'Kritis',
      status: counts['DQ-04'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Memeriksa transaksi dengan nominal atau jumlah unit <= 0.',
    },
    {
      ruleId: 'DQ-05',
      title: 'Karyawan Penanggung Jawab Tidak Valid',
      category: 'Atribusi Staf',
      affectedCount: counts['DQ-05'],
      severity: 'Tinggi',
      status: counts['DQ-05'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Memastikan setiap transaksi B2B terhubung ke akun karyawan internal aktif.',
    },
    {
      ruleId: 'DQ-06',
      title: 'Produk Tidak Terdaftar di Katalog',
      category: 'Referensi Produk',
      affectedCount: counts['DQ-06'],
      severity: 'Sedang',
      status: counts['DQ-06'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Mendeteksi nama/ID produk pada order yang tidak cocok dengan master produk.',
    },
    {
      ruleId: 'DQ-07',
      title: 'Tanggal Transaksi Tidak Wajar / Masa Depan',
      category: 'Validitas Tanggal',
      affectedCount: counts['DQ-07'],
      severity: 'Tinggi',
      status: counts['DQ-07'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Menyaring tanggal kosong, format rusak, atau tanggal melampaui hari ini.',
    },
    {
      ruleId: 'DQ-08',
      title: 'Selisih Bruto − Diskon vs Neto',
      category: 'Konsistensi Harga',
      affectedCount: counts['DQ-08'],
      severity: 'Sedang',
      status: counts['DQ-08'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Memeriksa konsistensi harga kotor, persentase diskon (0–60%), dan nilai bersih.',
    },
    {
      ruleId: 'DQ-09',
      title: 'Perbedaan Pembuat Order vs PIC Perusahaan',
      category: 'Kepemilikan Akun',
      affectedCount: counts['DQ-09'],
      severity: 'Sedang',
      status: counts['DQ-09'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Melacak transaksi yang dicatat oleh staf berbeda dari PIC perusahaan.',
    },
    {
      ruleId: 'DQ-10',
      title: 'Cakupan Wilayah & Target',
      category: 'Kebijakan CRM',
      affectedCount: counts['DQ-10'],
      severity: 'Info',
      status: counts['DQ-10'] === 0 ? 'Bersih' : 'Perlu Pemeriksaan',
      description: 'Memeriksa kesesuaian lokasi Jakarta untuk analisis regional & rekonsiliasi.',
    },
  ];

  const checksPassed = checks.filter((c) => c.status === 'Bersih').length;

  return {
    auditedAtLabel: new Date(nowMs).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    totalRawRecords,
    validNetRecords: transactions.length,
    excludedRecordsCount: Math.max(0, totalRawRecords - transactions.length),
    checksPassed,
    totalChecks: checks.length,
    checks,
    flaggedRecords,
    reconciliation: {
      passed: reconciliationPassed,
      rawDbValidNetRevenueIdr,
      kpiEngineNetRevenueIdr,
      employeeAttributedNetRevenueIdr,
      unattributedNetRevenueIdr,
      differenceIdr,
      note: reconciliationPassed
        ? 'Terrekonsiliasi penuh: Total penjualan bersih KPI Engine sama persis dengan agregasi transaksi sah database.'
        : `Ditemukan selisih ${formatIdr(differenceIdr)} antara database mentah dan KPI Engine.`,
    },
  };
}

// =============================================================================
// RETAIL INTELLIGENCE ANALYTICS (TRANSPARENT FORECASTING, STOCK, BASKETS, RFM)
// =============================================================================

export function computeRetailIntelligenceSuite(
  db: RuangrupaCrmDatabase,
  nowMs: number = Date.now()
): RetailIntelligenceSuite {
  const ref = getJakartaDateParts(nowMs);
  const disclaimer =
    'Perkiraan berdasarkan data historis transaksi CRM yang tersimpan, bukan angka pasti.';

  // Build 12 closed months ending at ref.month - 1 so partial current month never distorts averages
  const closedMonths = Array.from({ length: 12 }, (_, idx) => {
    const offset = 12 - idx;
    return buildMonthKey(ref.year, ref.month - offset);
  });
  const closedIdxMap = new Map(closedMonths.map((m, i) => [m.monthKey, i]));

  // Extract valid item-level monthly units (from both B2B orders & Storefront orders)
  const unitsByProdClosed = new Map<number, number[]>();
  const totalUnitsAllByProd = new Map<number, number>();
  for (const p of db.products || []) {
    unitsByProdClosed.set(p.id, new Array<number>(12).fill(0));
    totalUnitsAllByProd.set(p.id, 0);
  }

  // Also collect baskets for Co-Purchase / Basket analysis
  const productSetByBasket = new Map<string, Set<number>>();
  const productById = new Map((db.products || []).map((p) => [p.id, p]));
  const productIdByName = new Map(
    (db.products || []).map((p) => [p.name.trim().toLowerCase(), p.id])
  );

  const seenOrders = new Set<string>();
  const companyRfStats = new Map<
    number,
    {
      comp: B2bCompany;
      datesMs: number[];
      netTotalIdr: number;
      ordersCount: number;
    }
  >();

  for (const comp of db.b2bCompanies || []) {
    if (comp.isArchived || !comp.isCustomer) continue;
    const compStats = {
      comp,
      datesMs: [] as number[],
      netTotalIdr: 0,
      ordersCount: 0,
    };
    const compBasket = new Set<number>();

    for (const ord of comp.orders || []) {
      const dedupeKey = `B2B:${ord.orderNumber || `${comp.id}-${ord.id}`}`;
      if (!isCompletedPaidOrder(ord) || seenOrders.has(dedupeKey)) continue;
      if ((Number(ord.netAmountIdr) || 0) <= 0 || (Number(ord.qty) || 0) <= 0) continue;
      seenOrders.add(dedupeKey);

      const oMs = parseCrmDateMs(ord.orderDate || ord.createdAt, ord.orderDateMs, nowMs);
      const { monthKey } = getJakartaDateParts(oMs);
      const resolvedProdId =
        (ord.productId && productById.has(ord.productId) ? ord.productId : undefined) ||
        productIdByName.get((ord.productName || '').trim().toLowerCase());

      const qty = Math.max(1, Math.round(Number(ord.qty) || 1));
      if (resolvedProdId) {
        totalUnitsAllByProd.set(
          resolvedProdId,
          (totalUnitsAllByProd.get(resolvedProdId) || 0) + qty
        );
        const cIdx = closedIdxMap.get(monthKey);
        if (cIdx !== undefined) {
          const arr = unitsByProdClosed.get(resolvedProdId);
          if (arr) arr[cIdx] += qty;
        }
        compBasket.add(resolvedProdId);
      }

      compStats.datesMs.push(oMs);
      compStats.netTotalIdr += Math.round(Number(ord.netAmountIdr) || 0);
      compStats.ordersCount += 1;
    }

    if (compBasket.size >= 2) {
      productSetByBasket.set(`COMP:${comp.id}`, compBasket);
    }
    companyRfStats.set(comp.id, compStats);
  }

  for (const sOrd of db.orders || []) {
    const dedupeKey = `STORE:${sOrd.orderNumber}`;
    if (!isCompletedPaidOrder(sOrd) || seenOrders.has(dedupeKey)) continue;
    if ((Number(sOrd.totalAmount) || 0) <= 0) continue;
    seenOrders.add(dedupeKey);

    const oMs = parseCrmDateMs(sOrd.createdAt, sOrd.createdAtMs, nowMs);
    const { monthKey } = getJakartaDateParts(oMs);
    const orderBasket = new Set<number>();

    for (const li of sOrd.items || []) {
      const resolvedProdId =
        (li.productId && productById.has(li.productId) ? li.productId : undefined) ||
        productIdByName.get((li.name || '').trim().toLowerCase());
      const qty = Math.max(1, Math.round(Number(li.qty) || 1));
      if (resolvedProdId) {
        totalUnitsAllByProd.set(
          resolvedProdId,
          (totalUnitsAllByProd.get(resolvedProdId) || 0) + qty
        );
        const cIdx = closedIdxMap.get(monthKey);
        if (cIdx !== undefined) {
          const arr = unitsByProdClosed.get(resolvedProdId);
          if (arr) arr[cIdx] += qty;
        }
        orderBasket.add(resolvedProdId);
      }
    }
    if (orderBasket.size >= 2) {
      productSetByBasket.set(`STORE:${sOrd.orderNumber}`, orderBasket);
    }
  }

  // Count how many closed months across catalog have real sales
  let firstActiveClosedIdx = 12;
  for (let i = 0; i < 12; i++) {
    const sumMonth = Array.from(unitsByProdClosed.values()).reduce((s, arr) => s + arr[i], 0);
    if (sumMonth > 0) {
      firstActiveClosedIdx = i;
      break;
    }
  }
  const closedMonthsCount = Math.max(0, 12 - firstActiveClosedIdx);
  const lastClosedMonthLabel = closedMonths[11].label;

  // A & D: Product Demand Forecast & Inventory Planning
  const productForecasts: ProductDemandForecastRow[] = (db.products || []).map((prod) => {
    const arr = unitsByProdClosed.get(prod.id) || new Array<number>(12).fill(0);
    const activeWindow = arr.slice(firstActiveClosedIdx);
    const activeMonths = activeWindow.length;
    const closedTotalUnits = activeWindow.reduce((s, v) => s + v, 0);
    const totalUnitsAllTime = totalUnitsAllByProd.get(prod.id) || 0;

    const last3MonthsUnits = arr[9] + arr[10] + arr[11];
    const prior3MonthsUnits = arr[6] + arr[7] + arr[8];
    const avgMonthlyUnits =
      activeMonths > 0 ? Math.round((closedTotalUnits / activeMonths) * 10) / 10 : 0;
    const recent3mAvgUnits = Math.round((last3MonthsUnits / 3) * 10) / 10;

    let demandTrend: ProductDemandForecastRow['demandTrend'] = 'Stabil';
    if (closedMonthsCount < 4) {
      demandTrend = 'Data Minim';
    } else if (prior3MonthsUnits === 0 && last3MonthsUnits > 0) {
      demandTrend = 'Meningkat';
    } else if (prior3MonthsUnits > 0) {
      const chg = (last3MonthsUnits - prior3MonthsUnits) / prior3MonthsUnits;
      if (chg >= 0.15) demandTrend = 'Meningkat';
      else if (chg <= -0.15) demandTrend = 'Menurun';
    }

    // Transparent forecasting method selection
    let forecastNextMonthUnits = 0;
    let forecastMethod = 'Rata-rata Historis Sederhana';
    let forecastBasis = 'Belum ada penjualan pada bulan tertutup.';

    if (closedMonthsCount >= 3) {
      forecastMethod = 'Rata-rata Bergerak 3 Bulan Tertutup (Simple 3-Month Moving Average)';
      forecastNextMonthUnits = Math.round(recent3mAvgUnits);
      forecastBasis = `Berdasarkan ${last3MonthsUnits} unit terjual dalam 3 bulan tertutup (${closedMonths[9].label}–${closedMonths[11].label}) ÷ 3 = ${recent3mAvgUnits} unit/bln.`;
    } else if (activeMonths > 0) {
      forecastMethod = 'Rata-rata Historis Bulanan';
      forecastNextMonthUnits = Math.round(avgMonthlyUnits);
      forecastBasis = `Berdasarkan ${closedTotalUnits} unit selama ${activeMonths} bulan tertutup.`;
    }

    // Walk-forward backtest using 3-month moving average on months t >= firstActiveClosedIdx + 3
    let backtestErrorNote =
      'Metrik galat belum dihitung: dibutuhkan minimal 4 bulan historis tertutup untuk uji backtest.';
    if (closedMonthsCount >= 4) {
      let absErrSum = 0;
      let actualSum = 0;
      let testPts = 0;
      for (let t = firstActiveClosedIdx + 3; t < 12; t++) {
        const pred = (arr[t - 3] + arr[t - 2] + arr[t - 1]) / 3;
        absErrSum += Math.abs(arr[t] - pred);
        actualSum += arr[t];
        testPts += 1;
      }
      if (testPts > 0) {
        const mae = Math.round((absErrSum / testPts) * 10) / 10;
        const wapeStr =
          actualSum > 0
            ? ` · WAPE ${Math.round((absErrSum / actualSum) * 1000) / 10}%`
            : '';
        backtestErrorNote = `Uji historis ${testPts} bulan terakhir: MAE ${mae} unit/bln${wapeStr}.`;
      }
    }

    // Inventory & Restock Planning (Target Buffer = 1.5x perkiraan kebutuhan 1 bulan)
    const demandBaselineForStock = Math.max(forecastNextMonthUnits, Math.ceil(recent3mAvgUnits));
    const coverageMonths =
      recent3mAvgUnits > 0 ? Math.round((prod.stock / recent3mAvgUnits) * 10) / 10 : null;
    const targetSafetyBufferUnits = Math.ceil(demandBaselineForStock * 1.5);
    const suggestedRestockUnits =
      demandBaselineForStock > 0 ? Math.max(0, targetSafetyBufferUnits - prod.stock) : 0;

    let stockStatus: ProductDemandForecastRow['stockStatus'] = 'Normal';
    let inventoryRecommendation = `Stok saat ini (${prod.stock} unit) cukup untuk kebutuhan ±${coverageMonths ?? '-'} bulan ke depan.`;

    if (demandBaselineForStock > 0 && prod.stock <= demandBaselineForStock) {
      stockStatus = 'Stok Menipis';
      inventoryRecommendation = `Stok (${prod.stock} unit) hanya menutup <= 1 bulan perkiraan (${demandBaselineForStock} unit/bln). Disarankan tambah +${suggestedRestockUnits} unit untuk stok aman 1,5 bulan.`;
    } else if (last3MonthsUnits === 0 || recent3mAvgUnits < 1) {
      stockStatus = 'Lambat Bergerak';
      inventoryRecommendation =
        last3MonthsUnits === 0
          ? `Tidak ada penjualan dalam 3 bulan tertutup dengan stok tersisa ${prod.stock} unit. Pertimbangkan promo paket atau bundel produk.`
          : `Permintaan lambat (${recent3mAvgUnits} unit/bln) vs stok ${prod.stock} unit. Tahan pengadaan baru hingga stok terserap.`;
    }

    return {
      productId: prod.id,
      sku: prod.sku,
      name: prod.name,
      category: prod.category,
      currentStock: prod.stock,
      unitPriceIdr: prod.price,
      totalUnitsAllTime,
      last3MonthsUnits,
      prior3MonthsUnits,
      avgMonthlyUnits,
      recent3mAvgUnits,
      demandTrend,
      forecastNextMonthUnits,
      forecastBasis,
      forecastMethod,
      backtestErrorNote,
      disclaimer,
      coverageMonths,
      stockStatus,
      suggestedRestockUnits,
      inventoryRecommendation,
    };
  });

  productForecasts.sort(
    (a, b) =>
      b.forecastNextMonthUnits - a.forecastNextMonthUnits ||
      b.last3MonthsUnits - a.last3MonthsUnits
  );

  // C: Co-Purchase / Basket Association (Item-to-Item Cosine Similarity)
  const itemCounts = new Map<number, number>();
  const pairCounts = new Map<string, number>();

  for (const basket of productSetByBasket.values()) {
    const ids = Array.from(basket).sort((a, b) => a - b);
    for (const id of ids) {
      itemCounts.set(id, (itemCounts.get(id) || 0) + 1);
    }
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}:${ids[j]}`;
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
      }
    }
  }

  const coPurchaseBundles: CoPurchaseBundleRow[] = [];
  for (const [key, together] of pairCounts.entries()) {
    if (together < 2) continue;
    const [aStr, bStr] = key.split(':');
    const idA = Number(aStr);
    const idB = Number(bStr);
    const prodA = productById.get(idA);
    const prodB = productById.get(idB);
    if (!prodA || !prodB) continue;
    const cntA = itemCounts.get(idA) || 1;
    const cntB = itemCounts.get(idB) || 1;
    const sim = Math.round((together / Math.sqrt(cntA * cntB)) * 100) / 100;

    coPurchaseBundles.push({
      pairKey: key,
      productAId: idA,
      productAName: prodA.name,
      productBId: idB,
      productBName: prodB.name,
      coPurchaseCount: together,
      productACount: cntA,
      productBCount: cntB,
      similarityScore: sim,
      suggestedBundleName: `Paket ${prodA.category} + ${prodB.category}`,
      recommendationNote: `Dibeli oleh ${together} pelanggan yang sama (kemiripan keranjang ${(sim * 100).toFixed(0)}%). Cocok ditawarkan sebagai paket bundling.`,
    });
  }

  coPurchaseBundles.sort(
    (a, b) => b.coPurchaseCount - a.coPurchaseCount || b.similarityScore - a.similarityScore
  );

  // B & E: RFM Segmentation & Repeat Purchase Readiness
  const customerRfmList: CustomerRfmPredictionRow[] = [];
  for (const entry of companyRfStats.values()) {
    const dates = entry.datesMs.slice().sort((a, b) => a - b);
    const lastMs = dates.length > 0 ? dates[dates.length - 1] : null;
    const recencyDays =
      lastMs !== null ? Math.max(0, Math.floor((nowMs - lastMs) / 86400000)) : 999;
    const frequency = entry.ordersCount;
    const monetaryIdr = entry.netTotalIdr;
    const avgOrderValueIdr = frequency > 0 ? Math.round(monetaryIdr / frequency) : 0;

    let avgIntervalDays: number | null = null;
    if (frequency >= 2 && dates.length >= 2) {
      const spanDays = Math.max(1, Math.round((dates[dates.length - 1] - dates[0]) / 86400000));
      avgIntervalDays = Math.max(1, Math.round(spanDays / (frequency - 1)));
    }

    let rfmSegment: CustomerRfmPredictionRow['rfmSegment'] = 'Pelanggan Baru';
    let segmentExplanation = 'Baru melakukan 1 transaksi atau belum lama disetujui.';
    let segmentAction = 'Kirim katalog lanjutan 14 hari setelah pengiriman.';

    if (frequency >= 4 && recencyDays <= 60) {
      rfmSegment = 'Pelanggan Utama';
      segmentExplanation = `Sering membeli (${frequency}x), baru bertransaksi (${recencyDays} hari lalu), nilai belanja tinggi.`;
      segmentAction = 'Pertahankan prioritas layanan & tawarkan paket pengadaan kuartal berikutnya.';
    } else if (frequency >= 3 && recencyDays <= 120) {
      rfmSegment = 'Pelanggan Loyal';
      segmentExplanation = `Pembelian berulang stabil (${frequency}x), aktif dalam 4 bulan terakhir.`;
      segmentAction = 'Berikan penawaran cross-sell produk pelengkap sesuai histori pesanan.';
    } else if (frequency >= 2 && recencyDays > 120) {
      rfmSegment = 'Perlu Perhatian';
      segmentExplanation = `Pernah repeat order (${frequency}x) namun sudah ${recencyDays} hari tidak membeli.`;
      segmentAction = 'Lakukan follow-up PIC untuk cek kebutuhan ekspansi atau penggantian unit.';
    } else if (frequency === 2 && recencyDays <= 120) {
      rfmSegment = 'Berpotensi Repeat';
      segmentExplanation = `Sudah beli 2x dan aktif (${recencyDays} hari lalu), berpeluang naik menjadi Pelanggan Loyal.`;
      segmentAction = 'Informasikan manfaat Tier Copper/Silver untuk pembelian ke-3.';
    } else if (frequency <= 1 && recencyDays <= 90) {
      rfmSegment = 'Pelanggan Baru';
      segmentExplanation = `Baru ${frequency}x transaksi dalam ${recencyDays} hari terakhir.`;
      segmentAction = 'Pastikan kepuasan pengiriman pertama & jadwalkan follow-up kebutuhan tahap 2.';
    } else {
      rfmSegment = 'Pasif';
      segmentExplanation = `Belum ada pembelian berulang dan sudah ${recencyDays === 999 ? 'lama' : `${recencyDays} hari`} tidak aktif.`;
      segmentAction = 'Kirim pembaruan katalog & promo pembuka agar aktif kembali.';
    }

    let repeatReadiness: CustomerRfmPredictionRow['repeatReadiness'] = 'Rendah';
    let repeatReason = 'Belum ada riwayat pembelian berulang untuk menghitung siklus rata-rata.';
    if (frequency === 0) {
      repeatReadiness = 'Rendah';
      repeatReason = 'Belum tercatat transaksi lunas/termin pada klien ini.';
    } else if (avgIntervalDays !== null) {
      if (recencyDays >= Math.round(avgIntervalDays * 0.75) && recencyDays <= Math.round(avgIntervalDays * 2)) {
        repeatReadiness = 'Tinggi';
        repeatReason = `Siklus beli rata-rata tiap ${avgIntervalDays} hari; kini sudah ${recencyDays} hari sejak order terakhir.`;
      } else if (recencyDays > Math.round(avgIntervalDays * 2)) {
        repeatReadiness = 'Sedang';
        repeatReason = `Sudah ${recencyDays} hari (melewati siklus rata-rata ${avgIntervalDays} hari) — perlu re-aktivasi.`;
      } else {
        repeatReadiness = 'Rendah';
        repeatReason = `Baru ${recencyDays} hari sejak transaksi terakhir (siklus rata-rata ${avgIntervalDays} hari).`;
      }
    } else if (recencyDays >= 45 && recencyDays <= 150) {
      repeatReadiness = 'Sedang';
      repeatReason = `Pembelian tunggal ${recencyDays} hari lalu — waktu ideal untuk penawaran tahap kedua.`;
    } else {
      repeatReadiness = 'Rendah';
      repeatReason =
        recencyDays < 45
          ? `Baru transaksi ${recencyDays} hari lalu.`
          : `Sudah ${recencyDays} hari tanpa order lanjutan.`;
    }

    customerRfmList.push({
      companyId: entry.comp.id,
      ptName: entry.comp.ptName,
      city: entry.comp.city,
      assignedStaff: entry.comp.assignedStaff,
      recencyDays: lastMs !== null ? recencyDays : 0,
      frequency,
      monetaryIdr,
      avgOrderValueIdr,
      avgIntervalDays,
      rfmSegment,
      segmentExplanation,
      repeatReadiness,
      repeatReason,
      recommendedAction: segmentAction,
    });
  }

  const readinessRank: Record<CustomerRfmPredictionRow['repeatReadiness'], number> = {
    Tinggi: 0,
    Sedang: 1,
    Rendah: 2,
  };
  customerRfmList.sort(
    (a, b) =>
      readinessRank[a.repeatReadiness] - readinessRank[b.repeatReadiness] ||
      b.monetaryIdr - a.monetaryIdr
  );

  const segmentDefs: Array<{
    segment: CustomerRfmPredictionRow['rfmSegment'];
    explanation: string;
    recommendedAction: string;
  }> = [
    {
      segment: 'Pelanggan Utama',
      explanation: 'Beli ≥4x & aktif ≤60 hari',
      recommendedAction: 'Prioritaskan layanan & tawarkan kontrak kuartalan',
    },
    {
      segment: 'Pelanggan Loyal',
      explanation: 'Beli ≥3x & aktif ≤120 hari',
      recommendedAction: 'Tawarkan cross-sell produk pelengkap & tier loyalitas',
    },
    {
      segment: 'Berpotensi Repeat',
      explanation: 'Beli 2x dalam 120 hari terakhir',
      recommendedAction: 'Dorong pembelian ke-3 agar naik ke Tier Copper',
    },
    {
      segment: 'Pelanggan Baru',
      explanation: 'Baru 1x beli ≤90 hari',
      recommendedAction: 'Follow-up kepuasan pengiriman & kebutuhan ruang lanjutan',
    },
    {
      segment: 'Perlu Perhatian',
      explanation: 'Pernah repeat (≥2x) namun >120 hari pasif',
      recommendedAction: 'Segera hubungi PIC untuk mencegah kehilangan pelanggan',
    },
    {
      segment: 'Pasif',
      explanation: 'Hanya 0–1x beli dan lama tidak transaksi',
      recommendedAction: 'Kirim promo pembuka atau katalog produk terbaru',
    },
  ];

  const rfmSegmentSummary = segmentDefs.map((def) => {
    const matched = customerRfmList.filter((c) => c.rfmSegment === def.segment);
    return {
      segment: def.segment,
      count: matched.length,
      totalMonetaryIdr: matched.reduce((s, c) => s + c.monetaryIdr, 0),
      explanation: def.explanation,
      recommendedAction: def.recommendedAction,
    };
  });

  return {
    closedMonthsCount,
    lastClosedMonthLabel,
    disclaimer,
    productForecasts,
    coPurchaseBundles,
    coPurchaseBasisNote:
      coPurchaseBundles.length > 0
        ? `Ditemukan ${coPurchaseBundles.length} pasangan produk yang dibeli bersama oleh minimal 2 pelanggan/pesanan berbeda.`
        : 'Belum ada pasangan produk yang dibeli bersama oleh minimal 2 pelanggan berbeda.',
    customerRfmList,
    rfmSegmentSummary,
  };
}

