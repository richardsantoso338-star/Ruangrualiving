import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  DatabaseZap,
  Info,
  Package,
  Repeat,
  Search,
  ShieldCheck,
  Smile,
  Table2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  CUSTOMER_SOURCES,
  CustomerRfmPredictionRow,
  CustomerSource,
  EmployeeKpiPeriodKey,
  EmployeePerformanceStatusLabel,
  EmployeeSalesKpiRow,
  LoyaltyTier,
  RuangrupaCrmDatabase,
  ThemeTokens,
} from '../types/crm';
import { formatIdr, getLoyaltyTierDisplayLabel } from '../data/seedData';
import { apiClient } from '../utils/apiClient';
import {
  KpiPeriodPreset,
  auditTransactionDataQuality,
  computeEmployeeSalesKpiSummary,
  computeFullCrmKpiSuite,
  computeRetailIntelligenceSuite,
} from '../utils/crmKpiEngine';
import { GlinCard } from './GlinUiPrimitives';
import {
  BreakdownProgressBars,
  TremorBarChart,
  TremorDonutChart,
  TremorLineChart,
} from './TremorCharts';

interface CrmKpiDashboardModuleProps {
  t: ThemeTokens;
  db: RuangrupaCrmDatabase;
  isAdmin: boolean;
  onDbUpdated: (nextDb: RuangrupaCrmDatabase) => void;
  onShowToast: (msg: string) => void;
}

type MainKpiTab = 'team' | 'crm6' | 'retail' | 'rfm' | 'quality';

export default function CrmKpiDashboardModule({
  t,
  db,
  isAdmin,
  onDbUpdated,
  onShowToast,
}: CrmKpiDashboardModuleProps) {
  const [activeTab, setActiveTab] = useState<MainKpiTab>('team');

  // =========================================================================
  // TAB 1 STATE: EMPLOYEE SALES KPI & PRO-RATED PERFORMANCE
  // =========================================================================
  const [empPeriod, setEmpPeriod] = useState<EmployeeKpiPeriodKey>('current_month');
  const [empSearch, setEmpSearch] = useState('');
  const [empStatusFilter, setEmpStatusFilter] = useState<'ALL' | EmployeePerformanceStatusLabel>('ALL');
  const [empSortBy, setEmpSortBy] = useState<'achievement' | 'sales'>('achievement');
  const [selectedEmpIdentifier, setSelectedEmpIdentifier] = useState<string | null>(null);
  const [teamChartIdx, setTeamChartIdx] = useState<number | null>(null);
  const [empBarIdx, setEmpBarIdx] = useState<number | null>(null);
  const [empDetailChartIdx, setEmpDetailChartIdx] = useState<number | null>(null);

  const empSummary = useMemo(
    () => computeEmployeeSalesKpiSummary(db, empPeriod),
    [db, empPeriod]
  );

  const filteredEmployeeRows = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    const list = empSummary.employees.filter((row) => {
      if (empStatusFilter !== 'ALL' && row.statusLabel !== empStatusFilter) return false;
      if (!q) return true;
      return (
        row.fullName.toLowerCase().includes(q) ||
        row.identifier.toLowerCase().includes(q) ||
        row.employeeCode.toLowerCase().includes(q)
      );
    });
    if (empSortBy === 'sales') {
      return [...list].sort(
        (a, b) =>
          b.periodSalesIdr - a.periodSalesIdr ||
          b.achievementPct - a.achievementPct ||
          a.fullName.localeCompare(b.fullName)
      );
    }
    return list;
  }, [empSummary.employees, empSearch, empStatusFilter, empSortBy]);

  const selectedEmployeeRow: EmployeeSalesKpiRow | null = useMemo(() => {
    if (!selectedEmpIdentifier) return null;
    return empSummary.employees.find((e) => e.identifier === selectedEmpIdentifier) || null;
  }, [empSummary.employees, selectedEmpIdentifier]);

  const team12mChartData = useMemo(
    () =>
      empSummary.company12MonthTrend.map((pt) => ({
        label: pt.label,
        value: pt.revenueIdr,
        secondaryValue: pt.targetTotalIdr,
      })),
    [empSummary.company12MonthTrend]
  );

  // =========================================================================
  // TAB 2 STATE: 6 KPI UTAMA CRM & 6 TABEL BERBEDA (PRESERVED)
  // =========================================================================
  const [period, setPeriod] = useState<KpiPeriodPreset>('all');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 89);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [segment, setSegment] = useState<'ALL' | LoyaltyTier | CustomerSource>('ALL');
  const [selectedMetricKey, setSelectedMetricKey] = useState<string>('new_customers');
  const [showAllSixTables, setShowAllSixTables] = useState<boolean>(false);
  const [selectedChartIdx, setSelectedChartIdx] = useState<number | null>(null);

  // Input Survei CSAT riil untuk KPI #6
  const [showSurveyDrawer, setShowSurveyDrawer] = useState(false);
  const activeCompanies = useMemo(
    () => db.b2bCompanies.filter((c) => !c.isArchived),
    [db.b2bCompanies]
  );
  const [survCompanyId, setSurvCompanyId] = useState<number>(activeCompanies[0]?.id || 0);
  const [survCsat, setSurvCsat] = useState(5);
  const [survComment, setSurvComment] = useState('');

  const suite = useMemo(
    () =>
      computeFullCrmKpiSuite(db, {
        period,
        customStart,
        customEnd,
        segment,
      }),
    [db, period, customStart, customEnd, segment]
  );

  const inspectedMetric = useMemo(() => {
    return (
      suite.mainKpis.find((m) => m.key === selectedMetricKey) ||
      suite.mainKpis[0] ||
      null
    );
  }, [suite, selectedMetricKey]);

  const trendLineData = useMemo(
    () =>
      suite.trendSeries.map((pt) => ({
        label: pt.label,
        value: pt.ordersCount,
        secondaryValue: pt.newCustomers,
      })),
    [suite.trendSeries]
  );

  const revenueBarData = useMemo(
    () =>
      suite.trendSeries.map((pt) => ({
        label: pt.label,
        value: pt.revenueIdr,
      })),
    [suite.trendSeries]
  );

  const sourceBars = useMemo(
    () =>
      suite.sourceDistribution.map((s, idx) => ({
        key: s.source,
        label: s.source,
        sublabel: s.revenueIdr > 0 ? formatIdr(s.revenueIdr) : 'Belum ada transaksi berhasil',
        value: s.count,
        formattedValue: `${s.count} PT`,
        color: idx === 0 ? '#9A6B3F' : idx === 1 ? '#C59B6D' : '#6E685F',
      })),
    [suite.sourceDistribution]
  );

  const tierBars = useMemo(
    () =>
      suite.tierDistribution.map((item) => ({
        key: item.tier,
        label: `${getLoyaltyTierDisplayLabel(item.tier)} (${item.discountPercent}%)`,
        sublabel: `${item.pct.toFixed(1)}% dari pelanggan B2B resmi`,
        value: item.count,
        formattedValue: `${item.count} PT`,
        color:
          item.tier === 'Gold'
            ? '#B58432'
            : item.tier === 'Silver'
            ? '#7D8490'
            : item.tier === 'Copper'
            ? '#B86E43'
            : '#8E887E',
      })),
    [suite.tierDistribution]
  );

  // =========================================================================
  // TAB 3 & 4 STATE: RETAIL INTELLIGENCE (DEMAND, STOCK, BUNDLES, RFM)
  // =========================================================================
  const retailSuite = useMemo(() => computeRetailIntelligenceSuite(db), [db]);
  const [stockFilter, setStockFilter] = useState<'ALL' | 'Stok Menipis' | 'Normal' | 'Lambat Bergerak'>('ALL');
  const [expandedProductId, setExpandedProductId] = useState<number | null>(null);
  const [rfmSegmentFilter, setRfmSegmentFilter] = useState<'ALL' | CustomerRfmPredictionRow['rfmSegment']>('ALL');
  const [rfmSearch, setRfmSearch] = useState('');
  const [retailBarIdx, setRetailBarIdx] = useState<number | null>(null);
  const [retailDonutKey, setRetailDonutKey] = useState<string | null>(null);
  const [rfmBarIdx, setRfmBarIdx] = useState<number | null>(null);
  const [rfmDonutKey, setRfmDonutKey] = useState<string | null>(null);
  const [dqBarIdx, setDqBarIdx] = useState<number | null>(null);
  const [dqDonutKey, setDqDonutKey] = useState<string | null>(null);

  const filteredProductsForecast = useMemo(() => {
    if (stockFilter === 'ALL') return retailSuite.productForecasts;
    return retailSuite.productForecasts.filter((p) => p.stockStatus === stockFilter);
  }, [retailSuite.productForecasts, stockFilter]);

  const filteredRfmRows = useMemo(() => {
    const q = rfmSearch.trim().toLowerCase();
    return retailSuite.customerRfmList.filter((r) => {
      if (rfmSegmentFilter !== 'ALL' && r.rfmSegment !== rfmSegmentFilter) return false;
      if (!q) return true;
      return (
        r.ptName.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.assignedStaff.toLowerCase().includes(q)
      );
    });
  }, [retailSuite.customerRfmList, rfmSegmentFilter, rfmSearch]);

  // =========================================================================
  // TAB 5 STATE: ADMIN-ONLY DATA QUALITY AUDIT & RECONCILIATION
  // =========================================================================
  const dqAudit = useMemo(() => {
    if (!isAdmin) return null;
    return auditTransactionDataQuality(db);
  }, [db, isAdmin]);
  const [dqRuleFilter, setDqRuleFilter] = useState<string>('ALL');

  const filteredDqFlags = useMemo(() => {
    if (!dqAudit) return [];
    if (dqRuleFilter === 'ALL') return dqAudit.flaggedRecords;
    return dqAudit.flaggedRecords.filter((f) => f.ruleId === dqRuleFilter);
  }, [dqAudit, dqRuleFilter]);

  // =========================================================================
  // HANDLERS & HELPERS
  // =========================================================================
  const handleSubmitSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!survCompanyId) {
      onShowToast('Pilih perusahaan pelanggan terlebih dahulu.');
      return;
    }
    try {
      const res = await apiClient.recordCustomerSurvey({
        companyId: survCompanyId,
        csatScore: survCsat,
        npsScore: survCsat >= 4 ? 9 : survCsat === 3 ? 7 : 4,
        cesScore: survCsat,
        comment: survComment.trim(),
      });
      onDbUpdated(res.db);
      setSurvComment('');
      setShowSurveyDrawer(false);
      onShowToast('Skor survei kepuasan (CSAT) berhasil disimpan.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal menyimpan survei.');
    }
  };

  const renderPerformanceStatusText = (status: EmployeePerformanceStatusLabel) => {
    if (status === 'Target Tercapai') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Target Tercapai
        </span>
      );
    }
    if (status === 'Sedang Berjalan') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300">
          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
          Sedang Berjalan
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 dark:text-red-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Perlu Perhatian
      </span>
    );
  };

  const formatSignedPct = (pct: number | null) => {
    if (pct === null) return 'Data pembanding belum tersedia';
    return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
  };

  const renderDistinctKpiTable = (kpiKey: string) => {
    switch (kpiKey) {
      case 'new_customers': {
        const rows = suite.kpiTables.newCustomersRows;
        return (
          <GlinCard key="tbl-new_customers" variant="matte" t={t} className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                  <Table2 className={`w-3.5 h-3.5 ${t.primary}`} />
                  Tabel KPI 1: Daftar Pelanggan Baru B2B
                </h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Perusahaan B2B resmi yang disetujui dalam periode {suite.periodLabel}
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                {rows.length} PT baru
              </span>
            </div>
            {rows.length === 0 ? (
              <p className={`text-xs py-4 text-center ${t.textSec}`}>
                Belum ada pelanggan baru B2B pada periode ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">Nama PT / Perusahaan</th>
                      <th className="py-2 px-2 font-bold">Wilayah</th>
                      <th className="py-2 px-2 font-bold">Sumber Customer</th>
                      <th className="py-2 px-2 font-bold">Tanggal Disetujui</th>
                      <th className="py-2 px-2 font-bold">PIC Tim</th>
                      <th className="py-2 pl-2 font-bold text-right">Estimasi Kontrak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {rows.map((r) => (
                      <tr key={r.companyId} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-bold">{r.ptName}</td>
                        <td className="py-2 px-2">{r.city}</td>
                        <td className="py-2 px-2">{r.customerSource}</td>
                        <td className="py-2 px-2 font-mono tabular-nums">{r.approvedDate}</td>
                        <td className="py-2 px-2 font-mono font-bold">{r.assignedStaff}</td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums font-semibold">
                          {formatIdr(r.estimatedValueIdr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>
        );
      }

      case 'successful_orders': {
        const rows = suite.kpiTables.successfulOrdersRows;
        return (
          <GlinCard key="tbl-successful_orders" variant="matte" t={t} className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                  <Table2 className={`w-3.5 h-3.5 ${t.primary}`} />
                  Tabel KPI 2: Log Transaksi Berhasil (Volume Penjualan)
                </h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Transaksi berstatus Lunas, Termin, atau Termin B2B pada periode {suite.periodLabel}
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                {rows.length} transaksi
              </span>
            </div>
            {rows.length === 0 ? (
              <p className={`text-xs py-4 text-center ${t.textSec}`}>
                Belum ada transaksi berhasil pada periode ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">No. Transaksi</th>
                      <th className="py-2 px-2 font-bold">Perusahaan PT</th>
                      <th className="py-2 px-2 font-bold">Produk / Layanan</th>
                      <th className="py-2 px-2 font-bold text-right">Qty</th>
                      <th className="py-2 px-2 font-bold">Tanggal Order</th>
                      <th className="py-2 pl-2 font-bold text-right">Status Pembayaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {rows.map((r, i) => (
                      <tr key={`${r.orderNumber}-${i}`} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-mono font-bold">{r.orderNumber}</td>
                        <td className="py-2 px-2 font-semibold">{r.ptName}</td>
                        <td className="py-2 px-2 max-w-[220px] truncate" title={r.productName}>
                          {r.productName}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{r.qty}</td>
                        <td className="py-2 px-2 font-mono tabular-nums">{r.orderDate}</td>
                        <td className="py-2 pl-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                          {r.paymentStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>
        );
      }

      case 'total_net_revenue': {
        const rows = suite.kpiTables.netRevenueRows;
        return (
          <GlinCard key="tbl-total_net_revenue" variant="matte" t={t} className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                  <Table2 className={`w-3.5 h-3.5 ${t.primary}`} />
                  Tabel KPI 3: Rincian Pendapatan Bersih (Bruto, Diskon &amp; Neto)
                </h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Perhitungan Harga Produk − Diskon per transaksi pada periode {suite.periodLabel}
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums font-bold ${t.primary}`}>
                Total: {formatIdr(rows.reduce((s, r) => s + r.netAmountIdr, 0))}
              </span>
            </div>
            {rows.length === 0 ? (
              <p className={`text-xs py-4 text-center ${t.textSec}`}>
                Belum ada pendapatan bersih tercatat pada periode ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">No. Transaksi</th>
                      <th className="py-2 px-2 font-bold">Perusahaan PT</th>
                      <th className="py-2 px-2 font-bold text-right">Nilai Bruto</th>
                      <th className="py-2 px-2 font-bold text-right">Diskon</th>
                      <th className="py-2 px-2 font-bold text-right">Potongan</th>
                      <th className="py-2 px-2 font-bold text-right">Pendapatan Bersih</th>
                      <th className="py-2 pl-2 font-bold text-right">PIC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {rows.map((r, i) => (
                      <tr key={`${r.orderNumber}-rev-${i}`} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-mono font-bold">{r.orderNumber}</td>
                        <td className="py-2 px-2 font-semibold">{r.ptName}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatIdr(r.grossAmountIdr)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {r.discountPercent}%
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                          -{formatIdr(r.discountAmountIdr)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-extrabold">
                          {formatIdr(r.netAmountIdr)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono font-bold">{r.createdBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>
        );
      }

      case 'repeat_order_rate': {
        const rows = suite.kpiTables.repeatOrderRows;
        return (
          <GlinCard key="tbl-repeat_order_rate" variant="matte" t={t} className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                  <Table2 className={`w-3.5 h-3.5 ${t.primary}`} />
                  Tabel KPI 4: Frekuensi Pembelian &amp; Repeat Order per Perusahaan
                </h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Klasifikasi pembeli berulang (&gt;1 transaksi) dibandingkan pembeli tunggal
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                {rows.filter((r) => r.ordersCount > 1).length} / {rows.length} repeat buyer
              </span>
            </div>
            {rows.length === 0 ? (
              <p className={`text-xs py-4 text-center ${t.textSec}`}>
                Belum ada pelanggan pembeli pada periode ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">Perusahaan PT</th>
                      <th className="py-2 px-2 font-bold">Tier Loyalitas</th>
                      <th className="py-2 px-2 font-bold text-right">Jumlah Transaksi</th>
                      <th className="py-2 px-2 font-bold">Kategori Order</th>
                      <th className="py-2 px-2 font-bold">Transaksi Terakhir</th>
                      <th className="py-2 pl-2 font-bold text-right">Total Belanja Bersih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {rows.map((r) => (
                      <tr key={r.companyId} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-bold">{r.ptName}</td>
                        <td className="py-2 px-2 font-semibold">{r.tier}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">
                          {r.ordersCount}x
                        </td>
                        <td className="py-2 px-2">
                          <span
                            className={`text-xs font-bold ${
                              r.ordersCount > 1
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : t.textSec
                            }`}
                          >
                            {r.statusLabel}
                          </span>
                        </td>
                        <td className="py-2 px-2 font-mono tabular-nums">{r.lastOrderDate}</td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums font-semibold">
                          {formatIdr(r.totalNetIdr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>
        );
      }

      case 'average_order_value': {
        const rows = suite.kpiTables.aovRows;
        return (
          <GlinCard key="tbl-average_order_value" variant="matte" t={t} className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                  <Table2 className={`w-3.5 h-3.5 ${t.primary}`} />
                  Tabel KPI 5: Distribusi Nilai Transaksi vs Rata-rata (AOV)
                </h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Benchmark AOV periode aktif: {formatIdr(rows[0]?.benchmarkAovIdr || 0)}
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                {rows.length} transaksi
              </span>
            </div>
            {rows.length === 0 ? (
              <p className={`text-xs py-4 text-center ${t.textSec}`}>
                Belum ada transaksi untuk dihitung nilai rata-ratanya.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">No. Transaksi</th>
                      <th className="py-2 px-2 font-bold">Perusahaan PT</th>
                      <th className="py-2 px-2 font-bold text-right">Nilai Bersih</th>
                      <th className="py-2 px-2 font-bold text-right">Benchmark AOV</th>
                      <th className="py-2 px-2 font-bold text-right">Selisih vs AOV</th>
                      <th className="py-2 pl-2 font-bold text-right">Klasifikasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {rows.map((r, i) => (
                      <tr key={`${r.orderNumber}-aov-${i}`} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-mono font-bold">{r.orderNumber}</td>
                        <td className="py-2 px-2 font-semibold">{r.ptName}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">
                          {formatIdr(r.netAmountIdr)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatIdr(r.benchmarkAovIdr)}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                            r.varianceIdr >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {r.varianceIdr >= 0 ? '+' : ''}
                          {formatIdr(r.varianceIdr)}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <span
                            className={`text-xs font-bold ${
                              r.varianceIdr > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : t.textSec
                            }`}
                          >
                            {r.categoryLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>
        );
      }

      case 'csat':
      default: {
        const rows = suite.kpiTables.csatRows;
        return (
          <GlinCard key="tbl-csat" variant="matte" t={t} className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                  <Table2 className={`w-3.5 h-3.5 ${t.primary}`} />
                  Tabel KPI 6: Rekap Survei Kepuasan Pelanggan (CSAT / NPS / CES)
                </h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Respons survei pelanggan dalam periode {suite.periodLabel}
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                {rows.length} respons
              </span>
            </div>
            {rows.length === 0 ? (
              <p className={`text-xs py-4 text-center ${t.textSec}`}>
                Belum ada respons survei kepuasan pada periode ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">Responden / Perusahaan</th>
                      <th className="py-2 px-2 font-bold">Tanggal Survei</th>
                      <th className="py-2 px-2 font-bold text-right">CSAT (1–5)</th>
                      <th className="py-2 px-2 font-bold text-right">NPS (0–10)</th>
                      <th className="py-2 px-2 font-bold text-right">CES (1–5)</th>
                      <th className="py-2 pl-2 font-bold">Ulasan Pelanggan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {rows.map((r) => (
                      <tr key={r.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-bold">{r.ptName}</td>
                        <td className="py-2 px-2 font-mono tabular-nums">{r.surveyDate}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-extrabold">
                          {r.csatScore} / 5
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{r.npsScore}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{r.cesScore} / 5</td>
                        <td className="py-2 pl-2 max-w-[260px] truncate" title={r.comment}>
                          {r.comment}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>
        );
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* TOP NAVIGATION HEADER */}
      <GlinCard variant="matte" t={t} className="p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold tracking-tight">
              Dashboard KPI Penjualan &amp; Intelijen CRM
            </h2>
            <p className={`text-xs mt-0.5 ${t.textSec}`}>
              Pantau Total Penjualan, Pencapaian Target karyawan, Riwayat 12 Bulan, Permintaan Produk, serta Pembelian Ulang pelanggan dari transaksi sah database.
            </p>
          </div>
          <div className={`text-right text-[11px] font-mono tabular-nums ${t.textSec}`}>
            <span className="block font-semibold">
              Hari ke-{empSummary.daysElapsedInCurrentMonth}/{empSummary.totalDaysInCurrentMonth} ({empSummary.monthProgressPct.toFixed(0)}% bulan berjalan)
            </span>
            <span>{empSummary.targetSourceNote}</span>
          </div>
        </div>

        <div className={`flex flex-wrap gap-1.5 pt-2 border-t ${t.border}`}>
          {(
            [
              { id: 'team', label: 'Ringkasan & Kinerja Karyawan', Icon: Users },
              { id: 'crm6', label: '6 KPI Utama CRM & Tabel', Icon: Table2 },
              { id: 'retail', label: 'Produk, Stok & Perkiraan', Icon: Package },
              { id: 'rfm', label: 'Pelanggan & Pembelian Ulang', Icon: Repeat },
              ...(isAdmin
                ? ([{ id: 'quality', label: 'Kualitas Data & Rekonsiliasi', Icon: DatabaseZap }] as const)
                : []),
            ] as const
          ).map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  if (id !== 'team') setSelectedEmpIdentifier(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                    : `${t.border} ${t.surfaceVar} hover:border-[#9A6B3F]/60`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            );
          })}
        </div>
      </GlinCard>

      {/* =================================================================== */}
      {/* TAB 1: RINGKASAN & KINERJA KARYAWAN                                 */}
      {/* =================================================================== */}
      {activeTab === 'team' && (
        <>
          {selectedEmployeeRow ? (
            /* DETAIL KINERJA KARYAWAN */
            <div className="space-y-4">
              <GlinCard variant="matte" t={t} className="p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEmpIdentifier(null);
                      setEmpDetailChartIdx(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surfaceVar} text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#9A6B3F]`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Kembali ke Peringkat Karyawan
                  </button>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`text-xs font-mono font-bold ${t.primary}`}>
                      Peringkat #{selectedEmployeeRow.rank} dari {empSummary.employees.length}
                    </span>
                    {renderPerformanceStatusText(selectedEmployeeRow.statusLabel)}
                  </div>
                </div>

                {/* Identity Header */}
                <div className={`flex flex-wrap items-center justify-between gap-3 pb-3 border-b ${t.border}`}>
                  <div>
                    <p className={`text-[11px] font-mono ${t.textSec}`}>
                      {selectedEmployeeRow.employeeCode} · @{selectedEmployeeRow.identifier} · {selectedEmployeeRow.statusAccount}
                    </p>
                    <h3 className="text-lg font-extrabold tracking-tight">{selectedEmployeeRow.fullName}</h3>
                    <p className={`text-xs ${t.textSec}`}>
                      {selectedEmployeeRow.position} · {selectedEmployeeRow.department} · {selectedEmployeeRow.activeProspectsCount} prospek aktif
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`text-[11px] ${t.textSec}`}>{empSummary.periodLabel}</span>
                    <p className="text-xl font-extrabold font-mono tabular-nums">
                      {formatIdr(selectedEmployeeRow.periodSalesIdr)}
                    </p>
                    <p className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                      Target penuh: {formatIdr(selectedEmployeeRow.periodTargetIdr)}
                    </p>
                  </div>
                </div>

                {/* Status Explanation */}
                <div className="text-xs leading-relaxed">
                  <span className="font-bold">Ringkasan Kinerja: </span>
                  <span className={t.textSec}>{selectedEmployeeRow.statusReason}</span>
                </div>

                {/* 6 Flat Key Metrics for Employee Detail */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                    <span className={`text-[11px] font-semibold ${t.textSec}`}>Pencapaian Target</span>
                    <p className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
                      {selectedEmployeeRow.achievementPct.toFixed(1)}%
                    </p>
                    <p className={`text-[11px] font-mono tabular-nums mt-0.5 ${t.textSec}`}>
                      {empPeriod === 'current_month'
                        ? `Progres hari ke-${empSummary.daysElapsedInCurrentMonth}: ${selectedEmployeeRow.proRatedAchievementPct.toFixed(1)}% vs ${formatIdr(selectedEmployeeRow.proRatedTargetIdr)}`
                        : `Selisih: ${selectedEmployeeRow.varianceIdr >= 0 ? '+' : ''}${formatIdr(selectedEmployeeRow.varianceIdr)}`}
                    </p>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                    <span className={`text-[11px] font-semibold ${t.textSec}`}>
                      Perubahan Penjualan Bulanan ({empSummary.currentMonthLabel} vs {empSummary.prevMonthLabel})
                    </span>
                    <p className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
                      {selectedEmployeeRow.momChangePct !== null
                        ? `${selectedEmployeeRow.momChangePct > 0 ? '+' : ''}${selectedEmployeeRow.momChangePct.toFixed(1)}%`
                        : 'Belum ada pembanding'}
                    </p>
                    <p className={`text-[11px] font-mono tabular-nums mt-0.5 ${t.textSec}`}>
                      {formatIdr(selectedEmployeeRow.prevMonthSalesIdr)} → {formatIdr(selectedEmployeeRow.monthlyHistory[11]?.revenueIdr || 0)}
                    </p>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                    <span className={`text-[11px] font-semibold ${t.textSec}`}>Analisis 3 Bulan Terakhir</span>
                    <p className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
                      {selectedEmployeeRow.rolling3mAchievementPct.toFixed(1)}%
                    </p>
                    <p className={`text-[11px] font-mono tabular-nums mt-0.5 ${t.textSec}`}>
                      Total {formatIdr(selectedEmployeeRow.rolling3mSalesIdr)} / {formatIdr(selectedEmployeeRow.rolling3mTargetIdr)} (rata-rata {formatIdr(selectedEmployeeRow.rolling3mAvgSalesIdr)}/bln)
                    </p>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                    <span className={`text-[11px] font-semibold ${t.textSec}`}>Total Penjualan Tahunan (Jan–{empSummary.currentMonthLabel})</span>
                    <p className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
                      {formatIdr(selectedEmployeeRow.ytdSalesIdr)}
                    </p>
                    <p className={`text-[11px] font-mono tabular-nums mt-0.5 ${t.textSec}`}>
                      {selectedEmployeeRow.ytdAchievementPct.toFixed(1)}% dari target YTD {formatIdr(selectedEmployeeRow.ytdTargetIdr)}
                    </p>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                    <span className={`text-[11px] font-semibold ${t.textSec}`}>Perbandingan Tahunan (YoY)</span>
                    <p className="text-base font-extrabold font-mono tabular-nums mt-0.5">
                      {selectedEmployeeRow.yoyChangePct !== null
                        ? `${selectedEmployeeRow.yoyChangePct > 0 ? '+' : ''}${selectedEmployeeRow.yoyChangePct.toFixed(1)}%`
                        : 'Belum tersedia'}
                    </p>
                    <p className={`text-[11px] mt-0.5 ${t.textSec}`}>
                      {selectedEmployeeRow.yoyComparisonNote}
                    </p>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                    <span className={`text-[11px] font-semibold ${t.textSec}`}>Deteksi Penurunan Berulang</span>
                    <p
                      className={`text-base font-extrabold mt-0.5 ${
                        selectedEmployeeRow.sustainedDeclineDetected
                          ? 'text-red-700 dark:text-red-400'
                          : ''
                      }`}
                    >
                      {selectedEmployeeRow.sustainedDeclineStatus}
                    </p>
                    <p className={`text-[11px] mt-0.5 ${t.textSec}`}>
                      {selectedEmployeeRow.sustainedDeclineNote}
                    </p>
                  </div>
                </div>
              </GlinCard>

              {/* 12-Month Line Chart */}
              <GlinCard variant="matte" t={t} className="p-4 space-y-3">
                <div>
                  <h4 className="text-xs font-extrabold">
                    Grafik Riwayat Penjualan 12 Bulan — {selectedEmployeeRow.fullName}
                  </h4>
                  <p className={`text-[11px] ${t.textSec}`}>
                    Total penjualan 12 bulan: <span className="font-mono font-bold">{formatIdr(selectedEmployeeRow.totalRevenue12mIdr)}</span> · Garis putus-putus menunjukkan target bulanan {formatIdr(empSummary.targetPerEmployeeIdr)}.
                  </p>
                </div>
                <TremorLineChart
                  t={t}
                  data={selectedEmployeeRow.monthlyHistory.map((m) => ({
                    label: m.label,
                    value: m.revenueIdr,
                    secondaryValue: empSummary.targetPerEmployeeIdr,
                  }))}
                  selectedIndex={empDetailChartIdx}
                  onSelectPoint={(idx) => setEmpDetailChartIdx((prev) => (prev === idx ? null : idx))}
                  primaryLabel="Penjualan Aktual (IDR)"
                  secondaryLabel="Target Bulanan"
                  secondaryDashed
                  valueFormatter={(v) => formatIdr(v)}
                />
              </GlinCard>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <GlinCard variant="matte" t={t} className="lg:col-span-7 p-4 space-y-2.5">
                  <h4 className="text-xs font-extrabold">Riwayat Penjualan 12 Bulan</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                          <th className="py-2 pr-2 font-bold">Bulan</th>
                          <th className="py-2 px-2 font-bold text-right">Order</th>
                          <th className="py-2 px-2 font-bold text-right">Total Penjualan</th>
                          <th className="py-2 px-2 font-bold text-right">Pencapaian</th>
                          <th className="py-2 pl-2 font-bold text-right">Perubahan MoM</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5 dark:divide-white/5">
                        {selectedEmployeeRow.monthlyHistory
                          .slice()
                          .reverse()
                          .map((pt) => (
                            <tr key={pt.monthKey} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                              <td className="py-2 pr-2 font-mono font-bold">{pt.label}</td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums">{pt.ordersCount}</td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">
                                {formatIdr(pt.revenueIdr)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums">
                                {pt.targetPct.toFixed(1)}%
                              </td>
                              <td
                                className={`py-2 pl-2 text-right font-mono tabular-nums ${
                                  pt.momDeltaPct === null
                                    ? t.textSec
                                    : pt.momDeltaPct > 0
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : pt.momDeltaPct < 0
                                    ? 'text-red-700 dark:text-red-400'
                                    : t.textSec
                                }`}
                              >
                                {pt.momDeltaPct === null
                                  ? '-'
                                  : `${pt.momDeltaPct > 0 ? '+' : ''}${pt.momDeltaPct.toFixed(1)}%`}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="lg:col-span-5 p-4 space-y-2.5">
                  <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                    <ClipboardCheck className={`w-4 h-4 ${t.primary}`} />
                    Rekomendasi Tindakan Berbasis Data
                  </h4>
                  <ul className="space-y-2 text-xs">
                    {selectedEmployeeRow.recommendations.map((rec, idx) => (
                      <li
                        key={idx}
                        className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} leading-relaxed`}
                      >
                        {idx + 1}. {rec}
                      </li>
                    ))}
                  </ul>
                </GlinCard>
              </div>
            </div>
          ) : (
            /* RINGKASAN TIM & PERINGKAT KARYAWAN */
            <div className="space-y-4">
              {/* Period Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { k: 'current_month', l: 'Bulan Berjalan' },
                      { k: 'last_full_month', l: 'Bulan Penuh Terakhir' },
                      { k: 'rolling_3m', l: '3 Bulan Terakhir' },
                      { k: 'ytd', l: 'Tahunan (YTD)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.k}
                      type="button"
                      onClick={() => setEmpPeriod(opt.k)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap ${
                        empPeriod === opt.k
                          ? 'bg-[#2B2620] text-[#FAF8F4] border-[#9A6B3F]'
                          : `${t.border} ${t.surface}`
                      }`}
                    >
                      {opt.l}
                    </button>
                  ))}
                </div>
                <span className={`text-xs ${t.textSec}`}>
                  Periode aktif: <strong className={t.text}>{empSummary.periodLabel}</strong>
                </span>
              </div>

              {/* 6 Simple Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <GlinCard variant="matte" t={t} className="p-4 space-y-1">
                  <span className={`text-[11px] font-semibold ${t.textSec}`}>Total Penjualan Tim</span>
                  <p className="text-xl font-extrabold font-mono tabular-nums">
                    {formatIdr(empSummary.totalSalesIdr)}
                  </p>
                  <p className={`text-[11px] font-mono tabular-nums ${t.textSec}`}>
                    Periode pembanding sebelumnya: {formatIdr(empSummary.prevPeriodSalesIdr)}
                  </p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-4 space-y-1">
                  <span className={`text-[11px] font-semibold ${t.textSec}`}>Target Penjualan</span>
                  <p className="text-xl font-extrabold font-mono tabular-nums">
                    {formatIdr(empSummary.totalTargetIdr)}
                  </p>
                  <p className={`text-[11px] font-mono tabular-nums ${t.textSec}`}>
                    {empPeriod === 'current_month'
                      ? `Target progres hari ke-${empSummary.daysElapsedInCurrentMonth}: ${formatIdr(empSummary.totalProRatedTargetIdr)}`
                      : `${empSummary.employees.length} staf × ${formatIdr(empSummary.targetPerEmployeeIdr)}/bln`}
                  </p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-4 space-y-1">
                  <span className={`text-[11px] font-semibold ${t.textSec}`}>Pencapaian Target Tim</span>
                  <p className="text-xl font-extrabold font-mono tabular-nums">
                    {empSummary.teamAchievementPct.toFixed(1)}%
                  </p>
                  <p className={`text-[11px] font-mono tabular-nums ${t.textSec}`}>
                    {empPeriod === 'current_month'
                      ? `Sesuai progres tanggal: ${empSummary.teamProRatedAchievementPct.toFixed(1)}% dari ekspektasi`
                      : `Selisih: ${empSummary.teamVarianceIdr >= 0 ? '+' : ''}${formatIdr(empSummary.teamVarianceIdr)}`}
                  </p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-4 space-y-1">
                  <span className={`text-[11px] font-semibold ${t.textSec}`}>
                    Perubahan Penjualan Bulanan (MoM)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {empSummary.momTeamChangePct !== null && empSummary.momTeamChangePct >= 0 && (
                      <ArrowUpRight className="w-4 h-4 text-emerald-600" />
                    )}
                    {empSummary.momTeamChangePct !== null && empSummary.momTeamChangePct < 0 && (
                      <ArrowDownRight className="w-4 h-4 text-red-600" />
                    )}
                    <p className="text-xl font-extrabold font-mono tabular-nums">
                      {empSummary.momTeamChangePct !== null
                        ? formatSignedPct(empSummary.momTeamChangePct)
                        : 'Belum tersedia'}
                    </p>
                  </div>
                  <p className={`text-[11px] ${t.textSec}`}>
                    {empSummary.currentMonthLabel} dibanding {empSummary.prevMonthLabel}
                  </p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-4 space-y-1">
                  <span className={`text-[11px] font-semibold ${t.textSec}`}>
                    Analisis 3 Bulan &amp; Tahunan (YTD)
                  </span>
                  <p className="text-lg font-extrabold font-mono tabular-nums">
                    3 Bln: {empSummary.rolling3mTeamPct.toFixed(1)}% · YTD: {formatIdr(empSummary.ytdTeamSalesIdr)}
                  </p>
                  <p className={`text-[11px] ${t.textSec}`}>{empSummary.yoyTeamNote}</p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-4 space-y-1">
                  <span className={`text-[11px] font-semibold ${t.textSec}`}>Status Kinerja Karyawan</span>
                  <p className="text-sm font-extrabold pt-0.5">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {empSummary.achievedCount} Tercapai
                    </span>{' '}
                    ·{' '}
                    <span className="text-amber-700 dark:text-amber-300">
                      {empSummary.onTrackCount} Berjalan
                    </span>{' '}
                    ·{' '}
                    <span className="text-red-700 dark:text-red-400">
                      {empSummary.needsAttentionCount} Perlu Perhatian
                    </span>
                  </p>
                  <p className={`text-[11px] ${t.textSec}`}>
                    {empSummary.sustainedDeclineCount > 0
                      ? `${empSummary.sustainedDeclineCount} staf terdeteksi penurunan tren 3 bulan.`
                      : 'Tidak ada penurunan berulang antar 3 bulan pada tim.'}
                  </p>
                </GlinCard>
              </div>

              {/* 12-Month Company Sales vs Target Chart */}
              <GlinCard variant="matte" t={t} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                      <TrendingUp className={`w-4 h-4 ${t.primary}`} />
                      Riwayat Penjualan Tim 12 Bulan Terakhir vs Target
                    </h3>
                    <p className={`text-[11px] ${t.textSec}`}>
                      Dihitung dari transaksi berstatus dibayar &amp; selesai; garis putus-putus adalah akumulasi target tim.
                    </p>
                  </div>
                  {teamChartIdx !== null && empSummary.company12MonthTrend[teamChartIdx] && (
                    <span className="text-xs font-mono font-bold tabular-nums">
                      {empSummary.company12MonthTrend[teamChartIdx].label}:{' '}
                      {formatIdr(empSummary.company12MonthTrend[teamChartIdx].revenueIdr)} (
                      {empSummary.company12MonthTrend[teamChartIdx].ordersCount} transaksi)
                    </span>
                  )}
                </div>
                <TremorLineChart
                  t={t}
                  data={team12mChartData}
                  selectedIndex={teamChartIdx}
                  onSelectPoint={(idx) => setTeamChartIdx((prev) => (prev === idx ? null : idx))}
                  primaryLabel="Total Penjualan Tim (IDR)"
                  secondaryLabel="Target Tim per Bulan"
                  secondaryDashed
                  valueFormatter={(v) => formatIdr(v)}
                />
              </GlinCard>

              {/* Simplified 5-Column Employee Ranking Table */}
              <GlinCard variant="matte" t={t} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold">
                      Peringkat Karyawan — {empSummary.periodLabel}
                    </h3>
                    <p className={`text-[11px] ${t.textSec}`}>
                      Klik nama karyawan atau &ldquo;Lihat Rincian&rdquo; untuk membuka histori 12 bulan, perbandingan MoM/3 bulan/YTD, dan rekomendasi tindakan.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="relative">
                      <Search className={`w-3.5 h-3.5 absolute left-2.5 top-2.5 ${t.textSec}`} />
                      <input
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder="Cari karyawan..."
                        className={`pl-8 pr-3 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                      />
                    </div>
                    <select
                      value={empStatusFilter}
                      onChange={(e) =>
                        setEmpStatusFilter(e.target.value as 'ALL' | EmployeePerformanceStatusLabel)
                      }
                      aria-label="Filter Status Kinerja"
                      className={`px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                    >
                      <option value="ALL">Semua Status</option>
                      <option value="Target Tercapai">Target Tercapai</option>
                      <option value="Sedang Berjalan">Sedang Berjalan</option>
                      <option value="Perlu Perhatian">Perlu Perhatian</option>
                    </select>
                    <select
                      value={empSortBy}
                      onChange={(e) => setEmpSortBy(e.target.value as 'achievement' | 'sales')}
                      aria-label="Urutkan Peringkat"
                      className={`px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                    >
                      <option value="achievement">Urut: Pencapaian Tertinggi</option>
                      <option value="sales">Urut: Penjualan Tertinggi</option>
                    </select>
                  </div>
                </div>

                {filteredEmployeeRows.length === 0 ? (
                  <p className={`text-xs py-6 text-center ${t.textSec}`}>
                    Tidak ada karyawan yang sesuai dengan filter pencarian.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                          <th className="py-2.5 pr-3 font-bold">Karyawan</th>
                          <th className="py-2.5 px-2 font-bold text-right">Penjualan</th>
                          <th className="py-2.5 px-2 font-bold text-right">Target</th>
                          <th className="py-2.5 px-2 font-bold text-right">Pencapaian</th>
                          <th className="py-2.5 pl-2 font-bold text-right">Status Kinerja</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5 dark:divide-white/5">
                        {filteredEmployeeRows.map((row) => (
                          <tr
                            key={row.identifier}
                            onClick={() => setSelectedEmpIdentifier(row.identifier)}
                            className="cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-3 pr-3">
                              <div className="flex items-center gap-2">
                                <span className={`font-mono font-extrabold text-xs ${t.primary}`}>
                                  #{row.rank}
                                </span>
                                <div>
                                  <span className="font-extrabold block">{row.fullName}</span>
                                  <span className={`text-[10.5px] font-mono ${t.textSec}`}>
                                    @{row.identifier} · {row.periodOrdersCount} transaksi
                                    {row.sustainedDeclineDetected ? ' · Tren 3 bln turun' : ''}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums font-extrabold">
                              {formatIdr(row.periodSalesIdr)}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums">
                              <span>{formatIdr(row.periodTargetIdr)}</span>
                              {empPeriod === 'current_month' && (
                                <span className={`block text-[10px] ${t.textSec}`}>
                                  Progres: {formatIdr(row.proRatedTargetIdr)}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums">
                              <span className="font-extrabold">{row.achievementPct.toFixed(1)}%</span>
                              <div className="w-24 ml-auto h-1.5 rounded-full bg-black/10 dark:bg-white/10 mt-1 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.statusLabel === 'Target Tercapai'
                                      ? 'bg-emerald-600'
                                      : row.statusLabel === 'Sedang Berjalan'
                                      ? 'bg-amber-500'
                                      : 'bg-red-600'
                                  }`}
                                  style={{ width: `${Math.min(100, row.achievementPct)}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 pl-2 text-right">
                              <div className="flex flex-col items-end gap-0.5">
                                {renderPerformanceStatusText(row.statusLabel)}
                                <span className={`text-[10.5px] font-bold ${t.primary}`}>
                                  Lihat Rincian →
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </GlinCard>

              {/* Team Performance Comparison Bar Chart underneath Employee Table */}
              <GlinCard variant="matte" t={t} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                      <BarChart3 className={`w-4 h-4 ${t.primary}`} />
                      Grafik Perbandingan Penjualan vs Target per Karyawan
                    </h3>
                    <p className={`text-[11px] ${t.textSec}`}>
                      Klik batang grafik untuk melihat detail capaian rupiah karyawan pada periode {empSummary.periodLabel}.
                    </p>
                  </div>
                  {empBarIdx !== null && filteredEmployeeRows[empBarIdx] && (
                    <span className="text-xs font-mono font-bold tabular-nums">
                      {filteredEmployeeRows[empBarIdx].fullName}:{' '}
                      {formatIdr(filteredEmployeeRows[empBarIdx].periodSalesIdr)} /{' '}
                      {formatIdr(filteredEmployeeRows[empBarIdx].periodTargetIdr)} (
                      {filteredEmployeeRows[empBarIdx].achievementPct.toFixed(1)}%)
                    </span>
                  )}
                </div>
                <TremorBarChart
                  t={t}
                  data={filteredEmployeeRows.map((row) => ({
                    label: row.identifier,
                    value: row.periodSalesIdr,
                    secondaryValue: row.periodTargetIdr,
                  }))}
                  selectedIndex={empBarIdx}
                  onSelectBar={(idx) => setEmpBarIdx((prev) => (prev === idx ? null : idx))}
                  primaryLabel="Penjualan Aktual (IDR)"
                  secondaryLabel="Target (IDR)"
                />
              </GlinCard>
            </div>
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* TAB 2: 6 KPI UTAMA CRM & 6 TABEL BERBEDA (PRESERVED)                */}
      {/* =================================================================== */}
      {activeTab === 'crm6' && (
        <div className="space-y-4">
          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold">6 KPI Utama CRM (Tabel Berbeda per KPI)</h3>
                <p className={`text-[11px] ${t.textSec}`}>
                  Periode: <strong>{suite.periodLabel}</strong> · Segmen:{' '}
                  <strong>{suite.segmentLabel}</strong> · Pelanggan B2B Resmi:{' '}
                  <strong className="font-mono">{suite.activeCustomersCount} PT</strong> · Pendapatan Bersih:{' '}
                  <strong className="font-mono">{formatIdr(suite.realizedRevenueIdr)}</strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { k: 'all', l: 'Semua Periode' },
                    { k: '30d', l: '30 Hari' },
                    { k: '90d', l: '90 Hari' },
                    { k: '1y', l: '1 Tahun' },
                    { k: 'custom', l: 'Kustom' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.k}
                    type="button"
                    onClick={() => setPeriod(opt.k)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap ${
                      period === opt.k
                        ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                        : `${t.border} ${t.surfaceVar}`
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={segment}
                  onChange={(e) =>
                    setSegment(e.target.value as 'ALL' | LoyaltyTier | CustomerSource)
                  }
                  aria-label="Filter Segmen KPI"
                  className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.inputBg}`}
                >
                  <option value="ALL">Semua Segmen &amp; Sumber</option>
                  <optgroup label="Tingkat Loyalitas B2B">
                    <option value="Gold">Tier Gold (Diskon 15%)</option>
                    <option value="Silver">Tier Silver (Diskon 7%)</option>
                    <option value="Copper">Tier Copper (Diskon 3%)</option>
                    <option value="Reguler">Tier Reguler (Diskon 0%)</option>
                  </optgroup>
                  <optgroup label="Sumber Customer">
                    {CUSTOMER_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        Sumber: {src}
                      </option>
                    ))}
                  </optgroup>
                </select>

                {period === 'custom' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                    />
                    <span className={t.textSec}>s/d</span>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAllSixTables((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 ${
                    showAllSixTables
                      ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                      : `${t.border} ${t.surfaceVar}`
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  {showAllSixTables ? 'Tampilkan 1 Tabel Aktif' : 'Tampilkan Semua 6 Tabel KPI'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSurveyDrawer((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 ${
                    showSurveyDrawer
                      ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                      : `${t.border} ${t.surfaceVar}`
                  }`}
                >
                  <Smile className="w-3.5 h-3.5" />
                  Input Survei CSAT
                </button>
              </div>
            </div>

            {showSurveyDrawer && (
              <form
                onSubmit={handleSubmitSurvey}
                className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2.5 text-xs`}
              >
                <p className="font-extrabold">Input Survei Kepuasan Pelanggan (CSAT 1–5)</p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={survCompanyId}
                    onChange={(e) => setSurvCompanyId(Number(e.target.value))}
                    className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                  >
                    {activeCompanies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.ptName}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10">
                    <span>Skor CSAT (1-5)</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={survCsat}
                      onChange={(e) => setSurvCsat(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                      className={`w-14 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-mono text-center`}
                    />
                  </label>
                  <button type="submit" className="py-1.5 px-3 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] font-bold">
                    Simpan CSAT
                  </button>
                </div>
                <input
                  value={survComment}
                  onChange={(e) => setSurvComment(e.target.value)}
                  placeholder="Catatan komentar pelanggan (opsional)"
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
              </form>
            )}
          </GlinCard>

          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {suite.mainKpis.map((kpi) => {
              const isSel = inspectedMetric?.key === kpi.key;
              return (
                <button
                  key={kpi.key}
                  type="button"
                  onClick={() => setSelectedMetricKey(kpi.key)}
                  className={`text-left p-4 rounded-2xl border transition-all space-y-1.5 ${
                    isSel
                      ? 'border-[#9A6B3F] bg-[#9A6B3F]/10 shadow-sm'
                      : `${t.border} ${t.surface} hover:border-[#9A6B3F]/60`
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`text-[11px] font-bold ${t.primary}`}>{kpi.label}</span>
                    <Info className={`w-3.5 h-3.5 shrink-0 ${t.textSec}`} />
                  </div>
                  <p className="text-lg font-extrabold font-mono tabular-nums">
                    {kpi.displayValue}
                  </p>
                  <p className={`text-[10.5px] leading-snug ${t.textSec}`}>{kpi.formula}</p>
                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-black/5 dark:border-white/5 text-[10px]">
                    <span className={t.textSec}>Sampel: n = {kpi.sampleSize}</span>
                    <span className="font-mono truncate">{kpi.deltaLabel}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Calculation Detail */}
          {inspectedMetric && (
            <GlinCard variant="matte" t={t} className="p-4 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold">
                  Detail Perhitungan: {inspectedMetric.label} ({inspectedMetric.displayValue})
                </span>
                <span className={`font-mono text-[10.5px] ${t.primary}`}>
                  {inspectedMetric.category} · n = {inspectedMetric.sampleSize}
                </span>
              </div>
              <p className={`text-[11px] ${t.textSec}`}>
                <strong>Rumus Sederhana:</strong> {inspectedMetric.formula}
              </p>
              <p className={`text-[11px] ${t.textSec}`}>
                <strong>Perhitungan Aktual:</strong> {inspectedMetric.calculationDetail}
              </p>
              <p className={`text-[11px] ${t.textSec}`}>
                <strong>Sumber Data &amp; Periode:</strong> {inspectedMetric.dataSource} ·{' '}
                {inspectedMetric.periodLabel}
              </p>
              {inspectedMetric.limitationNote && (
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  Catatan: {inspectedMetric.limitationNote}
                </p>
              )}
            </GlinCard>
          )}

          {/* 6 Distinct KPI Tables */}
          {showAllSixTables ? (
            <div className="space-y-4">
              {suite.mainKpis.map((kpi) => renderDistinctKpiTable(kpi.key))}
            </div>
          ) : (
            inspectedMetric && renderDistinctKpiTable(inspectedMetric.key)
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <GlinCard variant="matte" t={t} className="lg:col-span-6 p-4 space-y-3">
              <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                <BarChart3 className={`w-4 h-4 ${t.primary}`} />
                Tren Transaksi Berhasil &amp; Pelanggan Baru B2B
              </h3>
              <TremorLineChart
                t={t}
                data={trendLineData}
                selectedIndex={selectedChartIdx}
                onSelectPoint={(idx) => setSelectedChartIdx((prev) => (prev === idx ? null : idx))}
                primaryLabel="Transaksi Berhasil"
                secondaryLabel="Pelanggan Baru B2B"
                secondaryDashed
              />
            </GlinCard>

            <GlinCard variant="matte" t={t} className="lg:col-span-6 p-4 space-y-3">
              <h3 className="text-xs font-extrabold">Total Pendapatan Bersih per Sub-Periode</h3>
              <TremorBarChart
                t={t}
                data={revenueBarData}
                selectedIndex={selectedChartIdx}
                onSelectBar={(idx) => setSelectedChartIdx((prev) => (prev === idx ? null : idx))}
                primaryLabel="Pendapatan Bersih (IDR)"
              />
            </GlinCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <GlinCard variant="matte" t={t} className="lg:col-span-6 p-4 space-y-3">
              <h3 className="text-xs font-extrabold">Sebaran Tingkatan Loyalitas B2B</h3>
              <BreakdownProgressBars
                t={t}
                items={tierBars}
                emptyMessage="Belum ada pelanggan B2B resmi."
              />
            </GlinCard>

            <GlinCard variant="matte" t={t} className="lg:col-span-6 p-4 space-y-3">
              <h3 className="text-xs font-extrabold">Pelanggan &amp; Pendapatan per Sumber</h3>
              <BreakdownProgressBars
                t={t}
                items={sourceBars}
                emptyMessage="Belum ada sumber customer yang tercatat."
              />
            </GlinCard>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: PRODUK, STOK & PERKIRAAN PERMINTAAN                          */}
      {/* =================================================================== */}
      {activeTab === 'retail' && (
        <div className="space-y-4">
          {/* Disclaimer Banner */}
          <GlinCard variant="matte" t={t} className="p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <Package className={`w-4 h-4 ${t.primary}`} />
                Perkiraan Permintaan Produk &amp; Perencanaan Persediaan
              </h3>
              <span className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                Basis: {retailSuite.closedMonthsCount} bulan penuh tertutup (s/d {retailSuite.lastClosedMonthLabel})
              </span>
            </div>
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              {retailSuite.disclaimer}
            </p>
          </GlinCard>

          {/* 4 Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <GlinCard variant="matte" t={t} className="p-3.5">
              <span className={`text-[11px] font-semibold ${t.textSec}`}>Total SKU Furnitur</span>
              <p className="text-xl font-extrabold font-mono tabular-nums mt-0.5">
                {retailSuite.productForecasts.length} Produk
              </p>
            </GlinCard>
            <GlinCard variant="matte" t={t} className="p-3.5">
              <span className={`text-[11px] font-semibold ${t.textSec}`}>Stok Menipis</span>
              <p className="text-xl font-extrabold font-mono tabular-nums text-red-700 dark:text-red-400 mt-0.5">
                {retailSuite.productForecasts.filter((p) => p.stockStatus === 'Stok Menipis').length} Produk
              </p>
            </GlinCard>
            <GlinCard variant="matte" t={t} className="p-3.5">
              <span className={`text-[11px] font-semibold ${t.textSec}`}>Permintaan Meningkat</span>
              <p className="text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {retailSuite.productForecasts.filter((p) => p.demandTrend === 'Meningkat').length} Produk
              </p>
            </GlinCard>
            <GlinCard variant="matte" t={t} className="p-3.5">
              <span className={`text-[11px] font-semibold ${t.textSec}`}>Pola Pembelian Bersama</span>
              <p className="text-xl font-extrabold font-mono tabular-nums mt-0.5">
                {retailSuite.coPurchaseBundles.length} Pasangan
              </p>
            </GlinCard>
          </div>

          {/* Product Demand & Stock Table */}
          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold">Tabel Permintaan Produk &amp; Kecukupan Persediaan</h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Klik baris produk untuk melihat metode perkiraan, uji galat historis (MAE/WAPE), dan rekomendasi stok.
                </p>
              </div>
              <select
                value={stockFilter}
                onChange={(e) =>
                  setStockFilter(
                    e.target.value as 'ALL' | 'Stok Menipis' | 'Normal' | 'Lambat Bergerak'
                  )
                }
                className={`px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
              >
                <option value="ALL">Semua Status Persediaan</option>
                <option value="Stok Menipis">Stok Menipis</option>
                <option value="Normal">Normal</option>
                <option value="Lambat Bergerak">Lambat Bergerak</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                    <th className="py-2 pr-3 font-bold">Produk</th>
                    <th className="py-2 px-2 font-bold text-right">Terjual 3 Bln</th>
                    <th className="py-2 px-2 font-bold text-right">Rata-rata / Bln</th>
                    <th className="py-2 px-2 font-bold text-right">Perkiraan Bln Depan</th>
                    <th className="py-2 px-2 font-bold text-right">Stok Gudang</th>
                    <th className="py-2 px-2 font-bold">Persediaan</th>
                    <th className="py-2 pl-2 font-bold text-right">Saran Restok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5">
                  {filteredProductsForecast.map((prod) => {
                    const isOpen = expandedProductId === prod.productId;
                    return (
                      <React.Fragment key={prod.productId}>
                        <tr
                          onClick={() =>
                            setExpandedProductId((curr) =>
                              curr === prod.productId ? null : prod.productId
                            )
                          }
                          className="cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                        >
                          <td className="py-2.5 pr-3">
                            <span className="font-extrabold block">{prod.name}</span>
                            <span className={`text-[10.5px] font-mono ${t.textSec}`}>
                              {prod.sku} · {prod.category} · Tren: {prod.demandTrend}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {prod.last3MonthsUnits} unit
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {prod.recent3mAvgUnits.toFixed(1)} unit
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-extrabold">
                            {prod.forecastNextMonthUnits} unit
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {prod.currentStock} unit
                          </td>
                          <td className="py-2.5 px-2">
                            <span
                              className={`text-xs font-bold ${
                                prod.stockStatus === 'Stok Menipis'
                                  ? 'text-red-700 dark:text-red-400'
                                  : prod.stockStatus === 'Lambat Bergerak'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {prod.stockStatus}
                            </span>
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-bold">
                            {prod.suggestedRestockUnits > 0
                              ? `+${prod.suggestedRestockUnits} unit`
                              : 'Cukup'}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className={t.surfaceVar}>
                            <td colSpan={7} className="p-3 text-[11px] space-y-1">
                              <p>
                                <strong>Metode Perkiraan:</strong> {prod.forecastMethod}
                              </p>
                              <p className={t.textSec}>
                                <strong>Basis Hitung:</strong> {prod.forecastBasis}
                              </p>
                              <p className={t.textSec}>
                                <strong>Evaluasi Historis:</strong> {prod.backtestErrorNote}
                              </p>
                              <p className={t.primary}>
                                <strong>Saran Persediaan:</strong> {prod.inventoryRecommendation}
                              </p>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </GlinCard>

          {/* Co-Purchase / Basket Recommendations */}
          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div>
              <h4 className="text-xs font-extrabold">
                Pola Pembelian Bersama &amp; Rekomendasi Paket Produk
              </h4>
              <p className={`text-[11px] ${t.textSec}`}>{retailSuite.coPurchaseBasisNote}</p>
            </div>
            {retailSuite.coPurchaseBundles.length === 0 ? (
              <p className={`text-xs py-4 text-center ${t.textSec}`}>
                Belum tersedia kombinasi produk yang dibeli bersama oleh minimal 2 pelanggan berbeda.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">Pasangan Produk</th>
                      <th className="py-2 px-2 font-bold">Nama Paket Disarankan</th>
                      <th className="py-2 px-2 font-bold text-right">Dibeli Bersama</th>
                      <th className="py-2 px-2 font-bold text-right">Skor Keterkaitan</th>
                      <th className="py-2 pl-2 font-bold">Rekomendasi Penawaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {retailSuite.coPurchaseBundles.map((b) => (
                      <tr key={b.pairKey} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-3 font-bold">
                          {b.productAName} + {b.productBName}
                        </td>
                        <td className="py-2.5 px-2">{b.suggestedBundleName}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold">
                          {b.coPurchaseCount} klien
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {(b.similarityScore * 100).toFixed(0)}%
                        </td>
                        <td className={`py-2.5 pl-2 text-[11px] ${t.textSec}`}>
                          {b.recommendationNote}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>

          {/* Retail Demand vs Stock & Inventory Status Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <GlinCard variant="matte" t={t} className="lg:col-span-7 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                    <BarChart3 className={`w-4 h-4 ${t.primary}`} />
                    Grafik Perkiraan Permintaan vs Stok Gudang SKU
                  </h4>
                  <p className={`text-[11px] ${t.textSec}`}>
                    Perbandingan kebutuhan bulan depan dengan stok tersedia saat ini.
                  </p>
                </div>
                {retailBarIdx !== null && filteredProductsForecast[retailBarIdx] && (
                  <span className="text-xs font-mono font-bold">
                    {filteredProductsForecast[retailBarIdx].sku}: Perkiraan{' '}
                    {filteredProductsForecast[retailBarIdx].forecastNextMonthUnits} / Stok{' '}
                    {filteredProductsForecast[retailBarIdx].currentStock}
                  </span>
                )}
              </div>
              <TremorBarChart
                t={t}
                data={filteredProductsForecast.slice(0, 8).map((p) => ({
                  label: p.sku || p.name.slice(0, 10),
                  value: p.forecastNextMonthUnits,
                  secondaryValue: p.currentStock,
                }))}
                selectedIndex={retailBarIdx}
                onSelectBar={(idx) => setRetailBarIdx((prev) => (prev === idx ? null : idx))}
                primaryLabel="Perkiraan Permintaan Bln Depan (Unit)"
                secondaryLabel="Stok Gudang (Unit)"
              />
            </GlinCard>

            <GlinCard variant="matte" t={t} className="lg:col-span-5 p-4 space-y-3">
              <h4 className="text-xs font-extrabold">Distribusi Status Persediaan SKU</h4>
              <TremorDonutChart
                t={t}
                slices={[
                  {
                    key: 'Normal',
                    label: 'Normal',
                    value: retailSuite.productForecasts.filter((p) => p.stockStatus === 'Normal').length,
                    color: '#2F6F4E',
                  },
                  {
                    key: 'Stok Menipis',
                    label: 'Stok Menipis',
                    value: retailSuite.productForecasts.filter((p) => p.stockStatus === 'Stok Menipis').length,
                    color: '#B84A39',
                  },
                  {
                    key: 'Lambat Bergerak',
                    label: 'Lambat Bergerak',
                    value: retailSuite.productForecasts.filter((p) => p.stockStatus === 'Lambat Bergerak').length,
                    color: '#C59B6D',
                  },
                ].filter((s) => s.value > 0)}
                centerLabel="Total SKU"
                centerValue={String(retailSuite.productForecasts.length)}
                selectedKey={retailDonutKey}
                onSelectSlice={(key) => {
                  const next = retailDonutKey === key ? null : key;
                  setRetailDonutKey(next);
                  setStockFilter(
                    (next as 'Stok Menipis' | 'Normal' | 'Lambat Bergerak' | null) || 'ALL'
                  );
                }}
              />
            </GlinCard>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: PELANGGAN & PEMBELIAN ULANG (RFM)                            */}
      {/* =================================================================== */}
      {activeTab === 'rfm' && (
        <div className="space-y-4">
          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div>
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <Repeat className={`w-4 h-4 ${t.primary}`} />
                Segmentasi Pelanggan &amp; Kesiapan Pembelian Ulang (RFM)
              </h3>
              <p className={`text-[11px] ${t.textSec}`}>
                Analisis dihitung dari jarak belanja terakhir (Recency), frekuensi transaksi berhasil (Frequency), dan total nilai pembelian bersih (Monetary) setiap klien B2B resmi.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {retailSuite.rfmSegmentSummary.map((seg) => {
                const isSel = rfmSegmentFilter === seg.segment;
                return (
                  <button
                    key={seg.segment}
                    type="button"
                    onClick={() =>
                      setRfmSegmentFilter((curr) => (curr === seg.segment ? 'ALL' : seg.segment))
                    }
                    className={`text-left p-3.5 rounded-xl border transition-colors space-y-1 ${
                      isSel
                        ? 'border-[#9A6B3F] bg-[#9A6B3F]/10'
                        : `${t.border} ${t.surfaceVar} hover:border-[#9A6B3F]/60`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">{seg.segment}</span>
                      <span className="font-mono tabular-nums text-xs font-extrabold">
                        {seg.count} PT
                      </span>
                    </div>
                    <p className="text-[11px] font-mono tabular-nums">
                      Total belanja: {formatIdr(seg.totalMonetaryIdr)}
                    </p>
                    <p className={`text-[10.5px] ${t.textSec}`}>{seg.explanation}</p>
                    <p className={`text-[10.5px] font-semibold ${t.primary}`}>
                      Saran: {seg.recommendedAction}
                    </p>
                  </button>
                );
              })}
            </div>
          </GlinCard>

          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold">
                  Prioritas Pembelian Ulang Pelanggan ({filteredRfmRows.length} PT)
                </h4>
                <p className={`text-[11px] ${t.textSec}`}>
                  Diurutkan berdasarkan kesiapan pembelian ulang tertinggi berdasarkan siklus historis masing-masing perusahaan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-2.5 ${t.textSec}`} />
                  <input
                    value={rfmSearch}
                    onChange={(e) => setRfmSearch(e.target.value)}
                    placeholder="Cari PT / kota / PIC..."
                    className={`pl-8 pr-3 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                  />
                </div>
                {rfmSegmentFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setRfmSegmentFilter('ALL')}
                    className={`px-2.5 py-1.5 rounded-xl border ${t.border} ${t.surfaceVar} text-xs font-bold`}
                  >
                    Tampilkan Semua Segmen
                  </button>
                )}
              </div>
            </div>

            {filteredRfmRows.length === 0 ? (
              <p className={`text-xs py-6 text-center ${t.textSec}`}>
                Tidak ada data pelanggan untuk filter segmen ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-3 font-bold">Pelanggan PT</th>
                      <th className="py-2 px-2 font-bold">Segmen</th>
                      <th className="py-2 px-2 font-bold text-right">Frekuensi</th>
                      <th className="py-2 px-2 font-bold text-right">Belanja Terakhir</th>
                      <th className="py-2 px-2 font-bold text-right">Siklus Rata-rata</th>
                      <th className="py-2 px-2 font-bold">Kesiapan Beli Ulang</th>
                      <th className="py-2 pl-2 font-bold">Alasan &amp; Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {filteredRfmRows.map((c) => (
                      <tr key={c.companyId} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-3">
                          <span className="font-extrabold block">{c.ptName}</span>
                          <span className={`text-[10.5px] font-mono ${t.textSec}`}>
                            {c.city} · PIC: {c.assignedStaff} · {formatIdr(c.monetaryIdr)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 font-semibold">{c.rfmSegment}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold">
                          {c.frequency}x
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {c.frequency > 0 ? `${c.recencyDays} hari lalu` : '-'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {c.avgIntervalDays !== null ? `${c.avgIntervalDays} hari` : '-'}
                        </td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`text-xs font-bold ${
                              c.repeatReadiness === 'Tinggi'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : c.repeatReadiness === 'Sedang'
                                ? 'text-amber-700 dark:text-amber-300'
                                : t.textSec
                            }`}
                          >
                            {c.repeatReadiness}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 max-w-[260px] text-[11px]">
                          <p>{c.repeatReason}</p>
                          <p className={`font-semibold ${t.primary}`}>{c.recommendedAction}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>

          {/* RFM Segment & Repeat Order Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <GlinCard variant="matte" t={t} className="lg:col-span-7 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                    <BarChart3 className={`w-4 h-4 ${t.primary}`} />
                    Grafik Total Belanja Bersih per Segmen RFM
                  </h4>
                  <p className={`text-[11px] ${t.textSec}`}>
                    Klik batang untuk menyorot nilai belanja &amp; jumlah perusahaan tiap segmen.
                  </p>
                </div>
                {rfmBarIdx !== null && retailSuite.rfmSegmentSummary[rfmBarIdx] && (
                  <span className="text-xs font-mono font-bold">
                    {retailSuite.rfmSegmentSummary[rfmBarIdx].segment}:{' '}
                    {formatIdr(retailSuite.rfmSegmentSummary[rfmBarIdx].totalMonetaryIdr)} (
                    {retailSuite.rfmSegmentSummary[rfmBarIdx].count} PT)
                  </span>
                )}
              </div>
              <TremorBarChart
                t={t}
                data={retailSuite.rfmSegmentSummary.map((seg) => ({
                  label: seg.segment.split(' ')[0] || seg.segment,
                  value: seg.totalMonetaryIdr,
                  secondaryValue: seg.count * 50000000,
                }))}
                selectedIndex={rfmBarIdx}
                onSelectBar={(idx) => setRfmBarIdx((prev) => (prev === idx ? null : idx))}
                primaryLabel="Total Belanja Bersih (IDR)"
              />
            </GlinCard>

            <GlinCard variant="matte" t={t} className="lg:col-span-5 p-4 space-y-3">
              <h4 className="text-xs font-extrabold">Proporsi Kesiapan Pembelian Ulang</h4>
              <TremorDonutChart
                t={t}
                slices={[
                  {
                    key: 'Tinggi',
                    label: 'Kesiapan Tinggi',
                    value: retailSuite.customerRfmList.filter((r) => r.repeatReadiness === 'Tinggi').length,
                    color: '#2F6F4E',
                  },
                  {
                    key: 'Sedang',
                    label: 'Kesiapan Sedang',
                    value: retailSuite.customerRfmList.filter((r) => r.repeatReadiness === 'Sedang').length,
                    color: '#9A6B3F',
                  },
                  {
                    key: 'Rendah',
                    label: 'Kesiapan Rendah',
                    value: retailSuite.customerRfmList.filter((r) => r.repeatReadiness === 'Rendah').length,
                    color: '#8E887E',
                  },
                ].filter((s) => s.value > 0)}
                centerLabel="Klien Resmi"
                centerValue={String(retailSuite.customerRfmList.length)}
                selectedKey={rfmDonutKey}
                onSelectSlice={(key) => setRfmDonutKey((prev) => (prev === key ? null : key))}
              />
            </GlinCard>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: KUALITAS DATA & REKONSILIASI (KHUSUS ADMIN)                  */}
      {/* =================================================================== */}
      {activeTab === 'quality' && isAdmin && dqAudit && (
        <div className="space-y-4">
          {/* Reconciliation Banner */}
          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <ShieldCheck className={`w-4 h-4 ${dqAudit.reconciliation.passed ? 'text-emerald-600' : 'text-red-600'}`} />
                Rekonsiliasi Data Penjualan &amp; Pemeriksaan Kualitas Transaksi
              </h3>
              <span className={`text-xs font-mono tabular-nums ${t.textSec}`}>
                Diaudit: {dqAudit.auditedAtLabel}
              </span>
            </div>

            <p
              className={`text-xs font-semibold ${
                dqAudit.reconciliation.passed
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {dqAudit.reconciliation.note}
            </p>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                <span className={`text-[11px] ${t.textSec}`}>Total Transaksi Sah Database</span>
                <p className="text-sm font-extrabold font-mono tabular-nums mt-0.5">
                  {formatIdr(dqAudit.reconciliation.rawDbValidNetRevenueIdr)}
                </p>
              </div>
              <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                <span className={`text-[11px] ${t.textSec}`}>Total Penjualan Bersih KPI Engine</span>
                <p className="text-sm font-extrabold font-mono tabular-nums mt-0.5">
                  {formatIdr(dqAudit.reconciliation.kpiEngineNetRevenueIdr)}
                </p>
              </div>
              <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                <span className={`text-[11px] ${t.textSec}`}>Teratribusi ke Staf / Toko</span>
                <p className="text-sm font-extrabold font-mono tabular-nums mt-0.5">
                  {formatIdr(dqAudit.reconciliation.employeeAttributedNetRevenueIdr)} /{' '}
                  {formatIdr(dqAudit.reconciliation.unattributedNetRevenueIdr)}
                </p>
              </div>
              <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar}`}>
                <span className={`text-[11px] ${t.textSec}`}>Record Sah / Dikecualikan</span>
                <p className="text-sm font-extrabold font-mono tabular-nums mt-0.5">
                  {dqAudit.validNetRecords} sah · {dqAudit.excludedRecordsCount} dikecualikan
                </p>
              </div>
            </div>
          </GlinCard>

          {/* 10 Quality Checks Grid */}
          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold">
                10 Pemeriksaan Otomatis Kualitas Data ({dqAudit.checksPassed}/{dqAudit.totalChecks} bersih)
              </h4>
              {dqRuleFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setDqRuleFilter('ALL')}
                  className={`px-2.5 py-1 rounded-lg border ${t.border} ${t.surfaceVar} text-xs font-bold`}
                >
                  Tampilkan Semua Temuan
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {dqAudit.checks.map((chk) => {
                const isSelected = dqRuleFilter === chk.ruleId;
                return (
                  <button
                    key={chk.ruleId}
                    type="button"
                    onClick={() =>
                      setDqRuleFilter((curr) => (curr === chk.ruleId ? 'ALL' : chk.ruleId))
                    }
                    className={`text-left p-3 rounded-xl border transition-colors space-y-1 ${
                      isSelected
                        ? 'border-[#9A6B3F] bg-[#9A6B3F]/10'
                        : `${t.border} ${t.surfaceVar} hover:border-[#9A6B3F]/60`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">
                        <span className="font-mono">{chk.ruleId}</span> · {chk.title}
                      </span>
                      <span
                        className={`text-xs font-mono font-bold ${
                          chk.status === 'Bersih'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {chk.affectedCount > 0 ? `${chk.affectedCount} temuan` : 'Bersih'}
                      </span>
                    </div>
                    <p className={`text-[11px] ${t.textSec}`}>{chk.description}</p>
                  </button>
                );
              })}
            </div>
          </GlinCard>

          {/* Flagged / Quarantined Records Table */}
          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <h4 className="text-xs font-extrabold">
              Daftar Transaksi Tertanda / Dikecualikan ({filteredDqFlags.length})
            </h4>
            {filteredDqFlags.length === 0 ? (
              <p className={`text-xs py-5 text-center ${t.textSec}`}>
                Tidak ada catatan anomali pada filter aturan ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} text-[11px] ${t.textSec}`}>
                      <th className="py-2 pr-2 font-bold">Aturan</th>
                      <th className="py-2 px-2 font-bold">No. Transaksi</th>
                      <th className="py-2 px-2 font-bold">Pelanggan</th>
                      <th className="py-2 px-2 font-bold">Tanggal</th>
                      <th className="py-2 px-2 font-bold text-right">Nilai</th>
                      <th className="py-2 px-2 font-bold">Temuan</th>
                      <th className="py-2 pl-2 font-bold">Penanganan Engine</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {filteredDqFlags.map((flag) => (
                      <tr key={flag.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 pr-2 font-mono font-bold">
                          {flag.ruleId}
                          <span
                            className={`block text-[10px] ${
                              flag.severity === 'Kritis'
                                ? 'text-red-700 dark:text-red-400'
                                : flag.severity === 'Tinggi' || flag.severity === 'Sedang'
                                ? 'text-amber-700 dark:text-amber-300'
                                : t.textSec
                            }`}
                          >
                            {flag.severity}
                          </span>
                        </td>
                        <td className="py-2 px-2 font-mono font-semibold">
                          {flag.referenceNo} ({flag.source})
                        </td>
                        <td className="py-2 px-2 font-semibold">{flag.entityName}</td>
                        <td className="py-2 px-2 font-mono tabular-nums">{flag.orderDate}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatIdr(flag.amountIdr)}
                        </td>
                        <td className="py-2 px-2 text-[11px]">{flag.reason}</td>
                        <td className={`py-2 pl-2 text-[11px] font-semibold ${t.primary}`}>
                          {flag.actionTaken}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlinCard>

          {/* Data Quality & Reconciliation Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <GlinCard variant="matte" t={t} className="lg:col-span-7 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                    <BarChart3 className={`w-4 h-4 ${t.primary}`} />
                    Grafik Rekonsiliasi Omzet &amp; Atribusi Transaksi
                  </h4>
                  <p className={`text-[11px] ${t.textSec}`}>
                    Perbandingan omzet sah database, KPI Engine, atribusi staf, dan transaksi portal toko.
                  </p>
                </div>
                {dqBarIdx !== null && (
                  <span className="text-xs font-mono font-bold">
                    {formatIdr(
                      [
                        dqAudit.reconciliation.rawDbValidNetRevenueIdr,
                        dqAudit.reconciliation.kpiEngineNetRevenueIdr,
                        dqAudit.reconciliation.employeeAttributedNetRevenueIdr,
                        dqAudit.reconciliation.unattributedNetRevenueIdr,
                      ][dqBarIdx] || 0
                    )}
                  </span>
                )}
              </div>
              <TremorBarChart
                t={t}
                data={[
                  { label: 'DB Sah', value: dqAudit.reconciliation.rawDbValidNetRevenueIdr },
                  { label: 'KPI Net', value: dqAudit.reconciliation.kpiEngineNetRevenueIdr },
                  {
                    label: 'Staf B2B',
                    value: dqAudit.reconciliation.employeeAttributedNetRevenueIdr,
                  },
                  {
                    label: 'Portal Toko',
                    value: dqAudit.reconciliation.unattributedNetRevenueIdr,
                  },
                ]}
                selectedIndex={dqBarIdx}
                onSelectBar={(idx) => setDqBarIdx((prev) => (prev === idx ? null : idx))}
                primaryLabel="Nilai Penjualan Bersih (IDR)"
              />
            </GlinCard>

            <GlinCard variant="matte" t={t} className="lg:col-span-5 p-4 space-y-3">
              <h4 className="text-xs font-extrabold">Status 10 Pemeriksaan Kualitas Data</h4>
              <TremorDonutChart
                t={t}
                slices={[
                  {
                    key: 'Bersih',
                    label: 'Aturan Bersih',
                    value: dqAudit.checksPassed,
                    color: '#2F6F4E',
                  },
                  {
                    key: 'Temuan',
                    label: 'Ada Temuan',
                    value: Math.max(0, dqAudit.totalChecks - dqAudit.checksPassed),
                    color: '#B84A39',
                  },
                ].filter((s) => s.value > 0)}
                centerLabel="Skor Audit"
                centerValue={`${dqAudit.checksPassed}/${dqAudit.totalChecks}`}
                selectedKey={dqDonutKey}
                onSelectSlice={(key) => setDqDonutKey((prev) => (prev === key ? null : key))}
              />
            </GlinCard>
          </div>
        </div>
      )}
    </div>
  );
}
