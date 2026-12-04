import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BadgePercent,
  Building2,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Lock,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Table2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  B2B_PROSPECT_STATUSES,
  B2bActivity,
  B2bCompany,
  B2bCompanyDraft,
  B2bCompanyOrder,
  B2bPic,
  B2bProspectStatus,
  CUSTOMER_SOURCES,
  CustomerSource,
  JAKARTA_AREAS,
  LoyaltyConfig,
  LoyaltyTier,
  RuangrupaCrmDatabase,
  StoreOrder,
  normalizeB2bProspectStatus,
  normalizeJakartaCity,
  StoreProduct,
  ThemeTokens,
  UtmParams,
  WorkScheduleItem,
} from '../types/crm';
import {
  DEFAULT_LOYALTY_CONFIG,
  formatIdr,
  formatLateDurationLabel,
  getEffectivePrice,
  getLoyaltyTierDisplayLabel,
  inferCustomerSourceFromLeadSource,
  inferProvinceFromCity,
  normalizeLoyaltyTier,
} from '../data/seedData';
import { apiClient } from '../utils/apiClient';
import {
  calculateB2bDiscountPricing,
  getB2bLoyaltyTier,
  isCompletedPaidOrder,
} from '../utils/crmKpiEngine';
import { CrmScheduleIcon } from './InternalIcons';

interface CompanyDiscountPayload {
  discountPercent: number;
  discountFixedIdr: number;
  discountCode: string;
  discountNote: string;
  discountedValueIdr: number;
}

export interface InternalStaffUserOption {
  identifier: string;
  fullName: string;
  department?: string;
}

export interface NewWorkSchedulePayload {
  companyId: number;
  picUsername: string;
  activityTitle: string;
  notes: string;
  scheduledDate: string;
  dueDate: string;
  dueTime: string;
}

export interface InitialCompanyScheduleInput {
  picUsername: string;
  activityTitle: string;
  notes: string;
  scheduledDate: string;
  dueDate: string;
  dueTime: string;
}

interface CrmB2bModuleProps {
  t: ThemeTokens;
  isAdmin: boolean;
  currentStaffId: string;
  internalStaffUsers: InternalStaffUserOption[];
  companies: B2bCompany[];
  workSchedules: WorkScheduleItem[];
  products: StoreProduct[];
  b2bDraft: B2bCompanyDraft | null;
  loyaltyConfig?: LoyaltyConfig;
  activeSubTab: 'dashboard' | 'prospects' | 'customers' | 'followups';
  capturedUtm?: UtmParams | null;
  onDbUpdated?: (nextDb: RuangrupaCrmDatabase) => void;
  onSaveDraft: (draft: B2bCompanyDraft | null) => void;
  onAddCompany: (
    company: Omit<B2bCompany, 'id' | 'createdAt' | 'activities'>,
    initialSchedule?: InitialCompanyScheduleInput
  ) => void;
  onUpdateCompany: (id: number, updated: Partial<B2bCompany>) => void;
  onConvertToCustomer: (id: number, approvedAtIso?: string) => void;
  onAddActivity: (companyId: number, activity: Omit<B2bActivity, 'id' | 'createdAt'>) => void;
  onToggleFollowUp: (companyId: number, activityId: number, done: boolean) => void;
  onAddWorkSchedule: (payload: NewWorkSchedulePayload) => void;
  onToggleWorkSchedule: (scheduleId: number, done: boolean) => void;
  onAddB2bOrder: (
    companyId: number,
    order: Omit<B2bCompanyOrder, 'id' | 'orderNumber' | 'createdAt' | 'orderDateMs'>
  ) => void;
  onUpdateB2bOrder?: (
    companyId: number,
    orderId: number,
    patch: Partial<B2bCompanyOrder>
  ) => void;
  onDeleteB2bOrder?: (companyId: number, orderId: number) => void;
  storeOrders?: StoreOrder[];
  onUpdateStoreOrder?: (orderNumber: string, patch: Partial<StoreOrder>) => Promise<void>;
  onApplyCompanyDiscount: (companyId: number, payload: CompanyDiscountPayload) => void;
  onClearCompanyDiscount: (companyId: number) => void;
  onShowToast: (msg: string) => void;
}

const EMPTY_PIC = (isPrimary = false): Omit<B2bPic, 'id'> => ({
  fullName: '',
  jobTitle: '',
  department: '',
  whatsappPhone: '',
  email: '',
  relationshipNotes: '',
  isPrimary,
});

function hasCompanyDiscount(comp: B2bCompany): boolean {
  return (comp.discountPercent || 0) > 0 || (comp.discountFixedIdr || 0) > 0;
}

function getCompanyNetValue(comp: B2bCompany): number {
  const gross = Math.max(0, comp.estimatedValueIdr || 0);
  if (!hasCompanyDiscount(comp)) return gross;
  if (typeof comp.discountedValueIdr === 'number' && comp.discountedValueIdr >= 0) {
    return comp.discountedValueIdr;
  }
  const pctOff = Math.round((gross * (comp.discountPercent || 0)) / 100);
  return Math.max(0, gross - pctOff - (comp.discountFixedIdr || 0));
}

function computeDiscountBreakdown(
  grossIdr: number,
  percent: number,
  fixedIdr: number
): { gross: number; pctAmount: number; fixedAmount: number; totalCut: number; net: number } {
  const gross = Math.max(0, Math.round(grossIdr));
  const cleanPct = Math.max(0, Math.min(90, percent));
  const cleanFixed = Math.max(0, Math.round(fixedIdr));
  const pctAmount = Math.round((gross * cleanPct) / 100);
  const totalCut = Math.min(gross, pctAmount + cleanFixed);
  const net = Math.max(0, gross - totalCut);
  return {
    gross,
    pctAmount,
    fixedAmount: Math.min(Math.max(0, gross - pctAmount), cleanFixed),
    totalCut,
    net,
  };
}

function normalizeCompanyKey(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/^(pt|cv|ud|pd|tbk)\.?\s+/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function formatIsoDateDisplay(iso: string): string {
  const clean = iso.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean || '-';
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const SCHEDULE_AGENDAS = [
  'Pengajuan Pertemuan',
  'Presentasi Katalog & Sampel',
  'Kirim Penawaran Resmi (Quotation)',
  'Survey Lokasi & Tata Ruang',
  'Negosiasi Termin & Kontrak',
  'Follow-up Persetujuan PO',
];

export default function CrmB2bModule({
  t,
  isAdmin,
  currentStaffId,
  internalStaffUsers,
  companies,
  workSchedules,
  products,
  b2bDraft,
  loyaltyConfig,
  activeSubTab,
  capturedUtm,
  onDbUpdated,
  onSaveDraft,
  onAddCompany,
  onUpdateCompany,
  onConvertToCustomer,
  onAddActivity,
  onToggleFollowUp,
  onAddWorkSchedule,
  onToggleWorkSchedule,
  onAddB2bOrder,
  onUpdateB2bOrder,
  onDeleteB2bOrder,
  storeOrders = [],
  onUpdateStoreOrder,
  onApplyCompanyDiscount,
  onClearCompanyDiscount,
  onShowToast,
}: CrmB2bModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [industryFilter, setIndustryFilter] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [listPage, setListPage] = useState(1);

  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState<B2bCompany | null>(null);
  const [detailCompanyId, setDetailCompanyId] = useState<number | null>(null);
  const [openDiscountInProfile, setOpenDiscountInProfile] = useState(false);
  const [openOrderInProfile, setOpenOrderInProfile] = useState(false);

  // Jadwal & Ambil Data state
  const [scheduleSubMode, setScheduleSubMode] = useState<'list' | 'capture'>('list');
  const [selectedPicFilter, setSelectedPicFilter] = useState<string>('ALL');
  const [scheduleStatusFilter, setScheduleStatusFilter] = useState<'ALL' | 'OPEN' | 'LATE' | 'DONE'>('ALL');
  const [showLegacyFollowUps, setShowLegacyFollowUps] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [captureCompanyQuery, setCaptureCompanyQuery] = useState('');
  const [captureCompanyId, setCaptureCompanyId] = useState<number | null>(null);
  const [capturePicUsername, setCapturePicUsername] = useState<string>(
    internalStaffUsers.find((u) => u.identifier === currentStaffId)?.identifier ||
      internalStaffUsers[0]?.identifier ||
      currentStaffId
  );
  const [captureAgenda, setCaptureAgenda] = useState<string>('Pengajuan Pertemuan');
  const [captureNotes, setCaptureNotes] = useState<string>('');
  const [captureScheduledDate, setCaptureScheduledDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [captureDueDate, setCaptureDueDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [captureDueTime, setCaptureDueTime] = useState<string>('17:00');

  const nonArchivedCompanies = useMemo(
    () => companies.filter((c) => !c.isArchived),
    [companies]
  );

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const deferredCaptureQuery = useDeferredValue(captureCompanyQuery);

  const activeProspects = useMemo(
    () => nonArchivedCompanies.filter((c) => !c.isCustomer),
    [nonArchivedCompanies]
  );
  const activeCustomers = useMemo(
    () => nonArchivedCompanies.filter((c) => c.isCustomer),
    [nonArchivedCompanies]
  );
  const pipelineValue = useMemo(
    () => activeProspects.reduce((s, c) => s + c.estimatedValueIdr, 0),
    [activeProspects]
  );
  const pendingFollowUps = useMemo(
    () =>
      nonArchivedCompanies.flatMap((c) =>
        c.activities.filter(
          (a) => !a.isFollowUpDone && (a.activityType === 'Follow-up' || a.nextFollowUpDate)
        )
      ),
    [nonArchivedCompanies]
  );

  const openSchedules = useMemo(
    () => workSchedules.filter((w) => w.status !== 'Selesai'),
    [workSchedules]
  );
  const overdueSchedules = useMemo(() => {
    const now = Date.now();
    return workSchedules.filter((w) => w.status !== 'Selesai' && now > w.deadlineMs);
  }, [workSchedules]);

  const captureSuggestions = useMemo(() => {
    const q = deferredCaptureQuery.trim().toLowerCase();
    if (!q) return nonArchivedCompanies.slice(0, 8);
    return nonArchivedCompanies
      .filter(
        (c) =>
          c.ptName.toLowerCase().includes(q) ||
          (c.brandName || '').toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          c.industry.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [nonArchivedCompanies, deferredCaptureQuery]);

  const resolvedCaptureCompany = useMemo(() => {
    if (captureCompanyId !== null) {
      const exact = nonArchivedCompanies.find((c) => c.id === captureCompanyId);
      if (exact) return exact;
    }
    const q = normalizeCompanyKey(captureCompanyQuery);
    if (q.length < 3) return null;
    return (
      nonArchivedCompanies.find((c) => {
        const ck = normalizeCompanyKey(c.ptName);
        const bk = normalizeCompanyKey(c.brandName || '');
        return ck === q || (bk && bk === q) || (q.length >= 4 && ck.includes(q));
      }) || null
    );
  }, [captureCompanyId, captureCompanyQuery, nonArchivedCompanies]);

  const selectCompanyForSchedule = (comp: B2bCompany) => {
    setCaptureCompanyId(comp.id);
    setCaptureCompanyQuery(comp.ptName);
    const matchingStaff = internalStaffUsers.find(
      (u) => u.identifier.toUpperCase() === (comp.assignedStaff || '').toUpperCase()
    );
    if (matchingStaff) {
      setCapturePicUsername(matchingStaff.identifier);
    }
  };

  const filteredWorkSchedules = useMemo(() => {
    const now = Date.now();
    return workSchedules
      .filter((w) => {
        if (selectedPicFilter !== 'ALL' && w.picUsername.toUpperCase() !== selectedPicFilter.toUpperCase()) {
          return false;
        }
        const isLate = w.status !== 'Selesai' && now > w.deadlineMs;
        if (scheduleStatusFilter === 'OPEN' && w.status === 'Selesai') return false;
        if (scheduleStatusFilter === 'LATE' && !isLate) return false;
        if (scheduleStatusFilter === 'DONE' && w.status !== 'Selesai') return false;
        return true;
      })
      .slice()
      .sort((a, b) => {
        const aDone = a.status === 'Selesai' ? 1 : 0;
        const bDone = b.status === 'Selesai' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        const aLate = a.status !== 'Selesai' && now > a.deadlineMs ? 0 : 1;
        const bLate = b.status !== 'Selesai' && now > b.deadlineMs ? 0 : 1;
        if (aLate !== bLate) return aLate - bLate;
        return a.deadlineMs - b.deadlineMs;
      });
  }, [workSchedules, selectedPicFilter, scheduleStatusFilter]);

  const discountedCompanies = useMemo(
    () => nonArchivedCompanies.filter((c) => hasCompanyDiscount(c)),
    [nonArchivedCompanies]
  );
  const totalB2bDiscountSavings = useMemo(
    () =>
      discountedCompanies.reduce(
        (sum, c) => sum + Math.max(0, (c.estimatedValueIdr || 0) - getCompanyNetValue(c)),
        0
      ),
    [discountedCompanies]
  );

  const detailCompany = useMemo(
    () => companies.find((c) => c.id === detailCompanyId) || null,
    [companies, detailCompanyId]
  );

  const openProfileModal = (
    companyId: number,
    expandDiscount = false,
    expandOrder = false
  ) => {
    setOpenDiscountInProfile(expandDiscount);
    setOpenOrderInProfile(expandOrder);
    setDetailCompanyId(companyId);
  };

  const openCreateDialog = () => {
    setEditingCompany(null);
    setShowAddEditModal(true);
  };

  const openEditDialog = (comp: B2bCompany) => {
    setEditingCompany(comp);
    setShowAddEditModal(true);
  };

  const isCustomersView = activeSubTab === 'customers';

  const baseList = useMemo(
    () =>
      companies.filter((c) => {
        const matchStage = isCustomersView ? c.isCustomer : !c.isCustomer;
        const matchArchive = showArchived ? true : !c.isArchived;
        return matchStage && matchArchive;
      }),
    [companies, isCustomersView, showArchived]
  );

  const industries = useMemo(
    () => Array.from(new Set(baseList.map((c) => c.industry).filter(Boolean))),
    [baseList]
  );

  const sourceSummaryRows = useMemo(() => {
    const map = new Map<CustomerSource, { count: number; customers: number; valueIdr: number }>();
    for (const src of CUSTOMER_SOURCES) {
      map.set(src, { count: 0, customers: 0, valueIdr: 0 });
    }
    for (const c of nonArchivedCompanies) {
      const src = (c.customerSource ||
        inferCustomerSourceFromLeadSource(c.leadSource)) as CustomerSource;
      const entry = map.get(src) || { count: 0, customers: 0, valueIdr: 0 };
      entry.count += 1;
      if (c.isCustomer) entry.customers += 1;
      entry.valueIdr += getCompanyNetValue(c);
      map.set(src, entry);
    }
    return CUSTOMER_SOURCES.map((source) => ({
      source,
      ...(map.get(source) || { count: 0, customers: 0, valueIdr: 0 }),
    })).filter((r) => r.count > 0 || r.source === 'Belum Diketahui');
  }, [nonArchivedCompanies]);

  const filteredList = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return baseList.filter((c) => {
      const resolvedSrc =
        c.customerSource || inferCustomerSourceFromLeadSource(c.leadSource);
      const matchQ =
        !q ||
        c.ptName.toLowerCase().includes(q) ||
        c.brandName.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.province || inferProvinceFromCity(c.city)).toLowerCase().includes(q) ||
        resolvedSrc.toLowerCase().includes(q) ||
        c.pics.some((p) => p.fullName.toLowerCase().includes(q));
      const matchStatus = isCustomersView || !statusFilter || c.prospectStatus === statusFilter;
      const matchInd = !industryFilter || c.industry === industryFilter;
      const matchSource = sourceFilter === 'ALL' || resolvedSrc === sourceFilter;
      return matchQ && matchStatus && matchInd && matchSource;
    });
  }, [
    baseList,
    deferredSearchQuery,
    statusFilter,
    industryFilter,
    sourceFilter,
    isCustomersView,
  ]);

  const PAGE_SIZE = 10;
  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const safePage = Math.min(listPage, totalPages);
  const pagedList = useMemo(
    () => filteredList.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredList, safePage]
  );

  useEffect(() => {
    setListPage(1);
  }, [deferredSearchQuery, statusFilter, industryFilter, sourceFilter, isCustomersView, showArchived]);

  return (
    <div className="space-y-3">
      {/* Saved Draft Banner */}
      {b2bDraft && (
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-600/35 space-y-2">
          <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
            Draft &apos;Tambah Klien&apos; tersimpan otomatis
          </p>
          <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
            Perusahaan: {b2bDraft.ptName || b2bDraft.pics?.[0]?.fullName || 'Belum bernama'}{' '}
            {b2bDraft.city ? `• ${b2bDraft.city}` : ''}
          </p>
          <div className="flex gap-2">
            <button
              onClick={openCreateDialog}
              className="px-3 py-1 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] text-[11px] font-bold"
            >
              Lanjutkan Draft
            </button>
            <button
              onClick={() => onSaveDraft(null)}
              className="px-3 py-1 rounded-lg border border-amber-600/40 text-amber-800 dark:text-amber-200 text-[11px] font-semibold"
            >
              Hapus Draft
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: DASHBOARD */}
      {activeSubTab === 'dashboard' && (
        <>
          {isAdmin && (
            <div className={`p-3.5 rounded-2xl border ${t.border} ${t.surface} space-y-1`}>
              <p className={`text-xs font-bold ${t.primary}`}>
                Ringkasan Portofolio Ruangrupa Living
              </p>
              <p className={`text-[11px] ${t.textSec}`}>
                Klien Korporat Resmi: {activeCustomers.length} PT • Prospek Aktif:{' '}
                {activeProspects.length} PT • Pipeline Estimasi: {formatIdr(pipelineValue)}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Dashboard Pipeline Jual Beli Furniture</h3>
            <button
              onClick={openCreateDialog}
              className="px-3.5 py-1.5 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold flex items-center gap-1 shadow-sm whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Perusahaan
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className={`p-3.5 rounded-xl border ${t.border} ${t.surface}`}>
              <p className={`text-[10px] ${t.textSec}`}>Total Pipeline Furniture</p>
              <p className="text-base font-bold font-mono tabular-nums mt-0.5">
                {activeProspects.length}
              </p>
            </div>
            <div className={`p-3.5 rounded-xl border ${t.border} ${t.surface}`}>
              <p className={`text-[10px] ${t.textSec}`}>Customer B2B Resmi</p>
              <p className="text-base font-bold font-mono tabular-nums mt-0.5 text-emerald-700 dark:text-emerald-400">
                {activeCustomers.length}
              </p>
            </div>
            <div className={`p-3.5 rounded-xl border ${t.border} ${t.surface}`}>
              <p className={`text-[10px] ${t.textSec}`}>Pipeline Estimasi</p>
              <p className={`text-sm font-mono tabular-nums font-bold mt-0.5 ${t.primary}`}>
                {formatIdr(pipelineValue)}
              </p>
              {totalB2bDiscountSavings > 0 && (
                <p className="text-[9.5px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                  Hemat Retainer: {formatIdr(totalB2bDiscountSavings)}
                </p>
              )}
            </div>
            <div className={`p-3.5 rounded-xl border ${t.border} ${t.surface}`}>
              <p className={`text-[10px] ${t.textSec}`}>Jadwal Tim Aktif</p>
              <p className="text-base font-bold font-mono tabular-nums mt-0.5">
                {openSchedules.length}
              </p>
              {overdueSchedules.length > 0 && (
                <p className="text-[9.5px] font-bold text-red-700 dark:text-red-400 mt-0.5">
                  {overdueSchedules.length} telat (terkirim ke Admin)
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className={`p-3.5 rounded-2xl border ${t.border} ${t.surface} space-y-2`}>
              <p className="text-xs font-bold">Distribusi Status Jual Beli Furniture</p>
              <div className="flex flex-wrap gap-1.5">
                {B2B_PROSPECT_STATUSES.map((st) => {
                  const count = activeProspects.filter((c) => c.prospectStatus === st).length;
                  return (
                    <span
                      key={st}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${t.surfaceVar} ${t.textSec}`}
                    >
                      {st}: {count}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className={`p-3.5 rounded-2xl border ${t.border} ${t.surface} space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold">Ringkasan Customer Berdasarkan Sumber</p>
                <span className={`text-[10px] font-mono tabular-nums ${t.textSec}`}>
                  {nonArchivedCompanies.length} entitas
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {sourceSummaryRows.map((row) => (
                  <div
                    key={row.source}
                    className={`p-2 rounded-xl border ${t.border} ${t.surfaceVar} flex flex-col justify-between`}
                  >
                    <span className="text-[10px] font-bold truncate" title={row.source}>
                      {row.source}
                    </span>
                    <div className="flex items-baseline justify-between gap-1 mt-1">
                      <span className="text-xs font-extrabold font-mono tabular-nums">
                        {row.count}
                      </span>
                      <span className={`text-[9px] font-mono ${t.textSec}`}>
                        {row.customers} resmi
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold">Perusahaan Terbaru</p>
            {companies
              .filter((c) => !c.isArchived)
              .slice(0, 5)
              .map((comp) => {
                const discounted = hasCompanyDiscount(comp);
                const netVal = getCompanyNetValue(comp);
                return (
                  <button
                    key={comp.id}
                    onClick={() => openProfileModal(comp.id)}
                    className={`w-full text-left p-3 rounded-2xl border ${t.border} ${t.surface} flex items-center justify-between gap-2 hover:border-[#9A6B3F]/60 transition-all`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs font-bold truncate">{comp.ptName}</p>
                        {discounted && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[9px] font-extrabold">
                            {comp.discountPercent ? `-${comp.discountPercent}%` : 'Diskon'}
                          </span>
                        )}
                      </div>
                      <p className={`text-[10px] truncate ${t.textSec}`}>
                        {comp.industry} • {comp.city} • Kontak: {comp.pics[0]?.fullName || '-'}
                      </p>
                      <p className={`text-[10px] font-mono tabular-nums font-bold mt-0.5 ${t.primary}`}>
                        {discounted ? (
                          <>
                            <span className="line-through opacity-50 mr-1.5 font-normal">
                              {formatIdr(comp.estimatedValueIdr)}
                            </span>
                            {formatIdr(netVal)}
                          </>
                        ) : (
                          formatIdr(comp.estimatedValueIdr)
                        )}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                        comp.isCustomer
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {comp.isCustomer ? 'Klien Resmi' : comp.prospectStatus}
                    </span>
                  </button>
                );
              })}
          </div>
        </>
      )}

      {/* TAB 2 & 3: PROSPECTS OR CUSTOMERS LIST */}
      {(activeSubTab === 'prospects' || activeSubTab === 'customers') && (
        <>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold">
              {isCustomersView
                ? `Customer B2B Resmi (${filteredList.length})`
                : `Pipeline Jual Beli Furniture (${filteredList.length})`}
            </h3>
            {!isCustomersView && (
              <button
                onClick={openCreateDialog}
                className="px-3.5 py-1.5 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold flex items-center gap-1 shadow-sm whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Perusahaan
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="relative sm:col-span-6">
              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${t.textSec}`} />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama PT, brand, kota, sumber, atau nama kontak..."
                className={`w-full pl-8 pr-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter Sumber Customer"
              className={`sm:col-span-4 px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
            >
              <option value="ALL">Semua Sumber Customer</option>
              {CUSTOMER_SOURCES.map((src) => (
                <option key={src} value={src}>
                  Sumber: {src}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`sm:col-span-2 px-3 py-2 rounded-xl text-[11px] font-semibold border whitespace-nowrap ${
                showArchived
                  ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                  : `${t.border} ${t.surface}`
              }`}
            >
              Arsip: {showArchived ? 'Ya' : 'Tidak'}
            </button>
          </div>

          {!isCustomersView && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setStatusFilter(null)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border shrink-0 ${
                  !statusFilter
                    ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                    : `${t.border} ${t.surface}`
                }`}
              >
                Semua Status
              </button>
              {B2B_PROSPECT_STATUSES.map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(statusFilter === st ? null : st)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border shrink-0 ${
                    statusFilter === st
                      ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                      : `${t.border} ${t.surface}`
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          )}

          {industries.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setIndustryFilter(null)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border shrink-0 ${
                  !industryFilter
                    ? 'bg-[#9A6B3F]/15 text-[#7A512B] dark:text-[#D6AE80] border-[#9A6B3F]'
                    : `${t.border} ${t.surface}`
                }`}
              >
                Semua Industri
              </button>
              {industries.map((ind) => (
                <button
                  key={ind}
                  onClick={() => setIndustryFilter(industryFilter === ind ? null : ind)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border shrink-0 ${
                    industryFilter === ind
                      ? 'bg-[#9A6B3F]/15 text-[#7A512B] dark:text-[#D6AE80] border-[#9A6B3F]'
                      : `${t.border} ${t.surface}`
                  }`}
                >
                  {ind}
                </button>
              ))}
            </div>
          )}

          {filteredList.length === 0 ? (
            <div className={`p-4 rounded-2xl border ${t.border} ${t.surface} text-xs ${t.textSec}`}>
              {isCustomersView
                ? 'Belum ada Klien resmi. Konversikan prospek dari menu Prospek PT melalui tombol "Jadikan Klien Resmi".'
                : 'Belum ada perusahaan prospek yang sesuai filter. Tekan "Add Company" untuk menambahkan calon klien.'}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                {pagedList.map((comp) => {
                  const discounted = hasCompanyDiscount(comp);
                  const netVal = getCompanyNetValue(comp);
                  const resolvedSource =
                    comp.customerSource || inferCustomerSourceFromLeadSource(comp.leadSource);
                  const resolvedProvince = comp.province || inferProvinceFromCity(comp.city);
                return (
                  <div
                    key={comp.id}
                    className={`p-3.5 rounded-2xl border ${t.border} ${t.surface} space-y-2`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-bold">{comp.ptName}</p>
                          {discounted && (
                            <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[9px] font-extrabold">
                              {comp.discountCode ? `${comp.discountCode} • ` : ''}
                              {comp.discountPercent ? `-${comp.discountPercent}%` : ''}
                              {comp.discountFixedIdr ? ` -${formatIdr(comp.discountFixedIdr)}` : ''}
                            </span>
                          )}
                        </div>
                        {comp.brandName && (
                          <p className={`text-[10px] font-semibold ${t.primary}`}>
                            Brand: {comp.brandName}
                          </p>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${
                          comp.isCustomer
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {comp.isCustomer ? 'Klien Resmi' : comp.prospectStatus}
                      </span>
                    </div>

                    {comp.isCustomer && (() => {
                      const paidCount = (comp.orders || []).filter((o) => isCompletedPaidOrder(o)).length;
                      const tierInfo = getB2bLoyaltyTier(paidCount, loyaltyConfig);
                      const displayTier = getLoyaltyTierDisplayLabel(comp.loyaltyTier || tierInfo.tier);
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-[#9A6B3F]/15 text-[#7A512B] dark:text-[#D6AE80] text-[9px] font-extrabold">
                            Tier {displayTier} · Diskon {comp.loyaltyDiscountPercent ?? tierInfo.discountPercent}%
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#EFEAE0] dark:bg-[#2E2922] text-[#7A512B] dark:text-[#D6AE80] text-[9px] font-semibold">
                            {paidCount}x pembelian selesai
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[9px] font-semibold">
                            Approve: {comp.approvedAt || comp.convertedAt || '-'}
                          </span>
                        </div>
                      );
                    })()}

                    <p className={`text-[10px] ${t.textSec}`}>
                      {comp.industry} · {comp.city}, {resolvedProvince}
                    </p>
                    <p className={`text-[10px] font-semibold ${t.primary}`}>
                      Sumber: {resolvedSource}
                      {comp.campaignName ? ` · Kampanye: ${comp.campaignName}` : ''}
                    </p>
                    <p className="text-[11px]">
                      Kontak ({comp.pics.length}): {comp.pics[0]?.fullName || '-'} (
                      {comp.pics[0]?.whatsappPhone || '-'})
                    </p>
                    <div className="flex items-center justify-between pt-1 gap-2">
                      <div>
                        {discounted ? (
                          <div className="flex flex-col">
                            <span className={`text-[10px] font-mono line-through ${t.textSec}`}>
                              {formatIdr(comp.estimatedValueIdr)}
                            </span>
                            <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              Net: {formatIdr(netVal)}
                            </span>
                          </div>
                        ) : (
                          <span className={`text-xs font-mono font-bold ${t.primary}`}>
                            {formatIdr(comp.estimatedValueIdr)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openProfileModal(comp.id, true)}
                          className="px-2.5 py-1 rounded-xl bg-[#9A6B3F]/12 border border-[#9A6B3F]/40 text-[#7A512B] dark:text-[#D6AE80] text-[11px] font-bold flex items-center gap-1 hover:bg-[#9A6B3F]/20 whitespace-nowrap"
                        >
                          <BadgePercent className="w-3 h-3" />
                          {discounted ? 'Ubah Diskon' : 'Beri Diskon'}
                        </button>
                        <button
                          onClick={() => openProfileModal(comp.id, false)}
                          className={`px-3 py-1 rounded-xl border ${t.border} text-[11px] font-semibold flex items-center gap-1 hover:border-[#9A6B3F] whitespace-nowrap`}
                        >
                          <Building2 className="w-3 h-3" />
                          Buka Profil
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-[11px]">
                  <span className={`font-mono tabular-nums ${t.textSec}`}>
                    Halaman {safePage} dari {totalPages} · {filteredList.length} entitas
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setListPage((p) => Math.max(1, p - 1))}
                      className={`px-3 py-1 rounded-lg border ${t.border} ${t.surface} disabled:opacity-40 font-semibold`}
                    >
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setListPage((p) => Math.min(totalPages, p + 1))}
                      className={`px-3 py-1 rounded-lg border ${t.border} ${t.surface} disabled:opacity-40 font-semibold`}
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* TABEL DATA KLIEN & DATA PEMBELIAN INTERAKTIF (EDITABLE SEMUA KOLOM) */}
      {activeSubTab !== 'followups' && (
        <EditableClientsAndOrdersPanel
          t={t}
          companies={nonArchivedCompanies}
          storeOrders={storeOrders}
          internalStaffUsers={internalStaffUsers}
          loyaltyConfig={loyaltyConfig}
          onUpdateCompany={onUpdateCompany}
          onUpdateB2bOrder={onUpdateB2bOrder}
          onDeleteB2bOrder={onDeleteB2bOrder}
          onUpdateStoreOrder={onUpdateStoreOrder}
          onShowToast={onShowToast}
        />
      )}

      {/* TAB 4: JADWAL TIM & AMBIL DATA */}
      {activeSubTab === 'followups' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#9A6B3F]/15 border border-[#9A6B3F]/35 flex items-center justify-center text-[#9A6B3F] dark:text-[#C59B6D]">
                <CrmScheduleIcon className="w-4 h-4" active variant="staff" />
              </div>
              <div>
                <h3 className="text-sm font-bold">Jadwal Kerja Tim Internal</h3>
                <p className={`text-[10px] ${t.textSec}`}>
                  {openSchedules.length} aktif · {overdueSchedules.length} melewati batas waktu
                </p>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setScheduleSubMode('list')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border whitespace-nowrap ${
                  scheduleSubMode === 'list'
                    ? 'bg-[#2B2620] text-[#FAF8F4] border-[#9A6B3F]'
                    : `${t.border} ${t.surface}`
                }`}
              >
                Jadwal Per Tim
              </button>
              <button
                type="button"
                onClick={() => setScheduleSubMode('capture')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border flex items-center gap-1 whitespace-nowrap ${
                  scheduleSubMode === 'capture'
                    ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                    : 'bg-[#9A6B3F]/12 text-[#7A512B] dark:text-[#D6AE80] border-[#9A6B3F]/40'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Ambil Data &amp; Buat Jadwal
              </button>
            </div>
          </div>

          {/* MENU KHUSUS: AMBIL DATA PERUSAHAAN -> AUTO MASUK JADWAL */}
          {scheduleSubMode === 'capture' && (
            <div className={`p-3.5 rounded-2xl border border-[#9A6B3F]/45 ${t.surface} space-y-3 text-xs`}>
              <div>
                <p className={`text-[11px] font-extrabold uppercase tracking-wider ${t.primary}`}>
                  Menu Ambil Data Perusahaan &amp; Buat Jadwal Otomatis
                </p>
                <p className={`text-[10.5px] ${t.textSec}`}>
                  Ketik atau pilih nama perusahaan untuk menarik data &amp; kontak otomatis, lalu isi
                  catatan serta tanggal batas waktu agar tidak lupa.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className={`text-[10.5px] font-bold ${t.textSec}`}>
                  1. Input / Cari Nama Perusahaan *
                </label>
                <div className="relative">
                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${t.textSec}`} />
                  <input
                    value={captureCompanyQuery}
                    onChange={(e) => {
                      setCaptureCompanyQuery(e.target.value);
                      setCaptureCompanyId(null);
                    }}
                    placeholder="Ketik nama PT / Brand perusahaan (contoh: Nusantara, Cakra, Sinar)..."
                    className={`w-full pl-8 pr-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                  />
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {captureSuggestions.map((comp) => {
                    const selected = resolvedCaptureCompany?.id === comp.id;
                    return (
                      <button
                        key={comp.id}
                        type="button"
                        onClick={() => selectCompanyForSchedule(comp)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border shrink-0 transition-colors ${
                          selected
                            ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F] font-extrabold'
                            : `${t.border} ${t.surfaceVar}`
                        }`}
                      >
                        {comp.ptName} ({comp.assignedStaff})
                      </button>
                    );
                  })}
                </div>
              </div>

              {resolvedCaptureCompany ? (
                <div className="p-2.5 rounded-xl border border-emerald-600/35 bg-emerald-500/10 space-y-1">
                  <p className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">
                    Data Perusahaan Terambil: {resolvedCaptureCompany.ptName}
                  </p>
                  <p className={`text-[10px] ${t.textSec}`}>
                    {resolvedCaptureCompany.industry} • {resolvedCaptureCompany.city} • Kontak Klien:{' '}
                    {resolvedCaptureCompany.pics[0]?.fullName || '-'} (
                    {resolvedCaptureCompany.pics[0]?.whatsappPhone || '-'}) • Penanggung Jawab:{' '}
                    <strong className={t.text}>{resolvedCaptureCompany.assignedStaff}</strong>
                  </p>
                </div>
              ) : (
                <div className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} text-[10.5px] ${t.textSec}`}>
                  Pilih perusahaan dari daftar cepat di atas atau ketik minimal 3 huruf nama PT yang
                  sudah terdaftar.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className={`text-[10.5px] font-bold ${t.textSec}`}>
                    2. Tim Penanggung Jawab (Username Tim) *
                  </span>
                  <select
                    value={capturePicUsername}
                    onChange={(e) => setCapturePicUsername(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs font-semibold`}
                  >
                    {internalStaffUsers.map((u) => (
                      <option key={u.identifier} value={u.identifier}>
                        {u.identifier} — {u.fullName}
                        {u.department ? ` (${u.department})` : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className={`text-[10.5px] font-bold ${t.textSec}`}>3. Agenda Pekerjaan *</span>
                  <input
                    value={captureAgenda}
                    onChange={(e) => setCaptureAgenda(e.target.value)}
                    placeholder="cth: Pengajuan Pertemuan"
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-1">
                {SCHEDULE_AGENDAS.map((ag) => (
                  <button
                    key={ag}
                    type="button"
                    onClick={() => setCaptureAgenda(ag)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      captureAgenda === ag
                        ? 'bg-[#2B2620] text-[#FAF8F4] border-[#9A6B3F]'
                        : `${t.border} ${t.surfaceVar} ${t.textSec}`
                    }`}
                  >
                    {ag}
                  </button>
                ))}
              </div>

              <label className="block space-y-1">
                <span className={`text-[10.5px] font-bold ${t.textSec}`}>
                  4. Catatan Pengingat Jadwal (biar tidak lupa) *
                </span>
                <textarea
                  rows={2}
                  value={captureNotes}
                  onChange={(e) => setCaptureNotes(e.target.value)}
                  placeholder="Tulis catatan penting, topik pertemuan, dokumen penawaran, atau detail follow-up..."
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Tanggal Jadwal</span>
                  <input
                    type="date"
                    value={captureScheduledDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setCaptureScheduledDate(v);
                      if (!captureDueDate || captureDueDate < v) setCaptureDueDate(v);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Batas Tanggal</span>
                  <input
                    type="date"
                    value={captureDueDate}
                    onChange={(e) => setCaptureDueDate(e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Batas Jam (WIB)</span>
                  <input
                    type="time"
                    value={captureDueTime}
                    onChange={(e) => setCaptureDueTime(e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </label>
              </div>

              <div className="p-2 rounded-xl bg-amber-500/12 border border-amber-600/35 flex items-start gap-2 text-[10.5px] text-amber-800 dark:text-amber-300">
                <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Jika pekerjaan melewati batas tanggal &amp; jam tanpa diselesaikan, status otomatis
                  menjadi <strong>TELAT</strong> dan masuk ke menu{' '}
                  <strong>Notif Khusus Pekerjaan</strong> Admin.
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!resolvedCaptureCompany) {
                    onShowToast('Pilih atau ketik nama perusahaan yang valid terlebih dahulu!');
                    return;
                  }
                  if (!captureNotes.trim()) {
                    onShowToast('Isi catatan jadwal agar tim tidak lupa!');
                    return;
                  }
                  onAddWorkSchedule({
                    companyId: resolvedCaptureCompany.id,
                    picUsername: capturePicUsername,
                    activityTitle: captureAgenda.trim() || 'Pengajuan Pertemuan',
                    notes: captureNotes.trim(),
                    scheduledDate: captureScheduledDate || todayIso,
                    dueDate: captureDueDate || captureScheduledDate || todayIso,
                    dueTime: captureDueTime || '17:00',
                  });
                  setCaptureNotes('');
                  setCaptureCompanyQuery('');
                  setCaptureCompanyId(null);
                  setSelectedPicFilter(capturePicUsername);
                  setScheduleSubMode('list');
                  onShowToast(
                    `Jadwal "${captureAgenda.trim() || 'Pengajuan Pertemuan'}" masuk ke Tim ${capturePicUsername}!`
                  );
                }}
                className="w-full py-2.5 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] font-extrabold text-xs shadow-sm"
              >
                Ambil Data &amp; Masukkan ke Jadwal Tim
              </button>
            </div>
          )}

          {/* JADWAL PER TIM INTERNAL */}
          {scheduleSubMode === 'list' && (
            <>
              <div className={`p-3 rounded-2xl border ${t.border} ${t.surface} space-y-2`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${t.textSec}`}>
                    <Users className={`w-3.5 h-3.5 ${t.primary}`} />
                    Filter Jadwal Berdasarkan Tim Internal
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPicFilter(currentStaffId)}
                    className={`text-[10px] font-bold ${t.primary}`}
                  >
                    Jadwal Saya ({currentStaffId})
                  </button>
                </div>

                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedPicFilter('ALL')}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 ${
                      selectedPicFilter === 'ALL'
                        ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                        : `${t.border} ${t.surfaceVar}`
                    }`}
                  >
                    Semua Tim ({workSchedules.length})
                  </button>
                  {internalStaffUsers.map((staff) => {
                    const picList = workSchedules.filter(
                      (w) => w.picUsername.toUpperCase() === staff.identifier.toUpperCase()
                    );
                    const picOpen = picList.filter((w) => w.status !== 'Selesai').length;
                    const picLate = picList.filter(
                      (w) => w.status !== 'Selesai' && Date.now() > w.deadlineMs
                    ).length;
                    const active =
                      selectedPicFilter.toUpperCase() === staff.identifier.toUpperCase();
                    return (
                      <button
                        key={staff.identifier}
                        type="button"
                        onClick={() => setSelectedPicFilter(staff.identifier)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 flex items-center gap-1 ${
                          active
                            ? 'bg-[#2B2620] text-[#FAF8F4] border-[#9A6B3F]'
                            : `${t.border} ${t.surfaceVar}`
                        }`}
                      >
                        <span>
                          Tim {staff.identifier} ({picOpen})
                        </span>
                        {picLate > 0 && (
                          <span className="px-1 py-0.2 rounded-full bg-red-600 text-white text-[8.5px] font-extrabold">
                            {picLate} telat
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-1.5 overflow-x-auto">
                  {(
                    [
                      { id: 'ALL', label: 'Semua Status' },
                      { id: 'OPEN', label: 'Aktif' },
                      { id: 'LATE', label: `Telat (${overdueSchedules.length})` },
                      { id: 'DONE', label: 'Selesai' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setScheduleStatusFilter(st.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border shrink-0 ${
                        scheduleStatusFilter === st.id
                          ? 'bg-[#2B2620] text-[#FAF8F4] border-[#9A6B3F]'
                          : `${t.border} ${t.surfaceVar} ${t.textSec}`
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredWorkSchedules.length === 0 ? (
                <div className={`p-4 rounded-2xl border ${t.border} ${t.surface} text-xs ${t.textSec}`}>
                  Belum ada jadwal pada filter tim ini. Klik &ldquo;Ambil Data &amp; Buat Jadwal&rdquo;
                  untuk menambahkan jadwal baru.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredWorkSchedules.map((sched) => {
                    const isDone = sched.status === 'Selesai';
                    const isOverdue = !isDone && Date.now() > sched.deadlineMs;
                    const isToday = !isDone && !isOverdue && sched.scheduledDate === todayIso;
                    return (
                      <div
                        key={sched.id}
                        className={`p-3 rounded-2xl border ${
                          isOverdue
                            ? 'border-red-500/45 bg-red-500/5'
                            : isToday
                            ? 'border-[#9A6B3F]/45 ' + t.surface
                            : `${t.border} ${t.surface}`
                        } space-y-2`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isDone}
                              onChange={(e) => onToggleWorkSchedule(sched.id, e.target.checked)}
                              className="mt-1 accent-[#9A6B3F]"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="px-1.5 py-0.5 rounded bg-[#2B2620] text-[#E6C79C] font-mono text-[9.5px] font-extrabold">
                                  Tim {sched.picUsername}
                                </span>
                                <p className="text-xs font-extrabold truncate">{sched.ptName}</p>
                              </div>
                              <p
                                className={`text-[11px] font-bold mt-0.5 ${
                                  isDone ? 'line-through opacity-60' : ''
                                }`}
                              >
                                {sched.activityTitle}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold shrink-0 flex items-center gap-1 ${
                              isDone
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : isOverdue
                                ? 'bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/40'
                                : isToday
                                ? 'bg-[#9A6B3F]/15 text-[#7A512B] dark:text-[#D6AE80]'
                                : 'bg-[#EFEAE0] dark:bg-white/10 text-[#6E685F] dark:text-[#B8AFA2]'
                            }`}
                          >
                            {isOverdue && <AlertTriangle className="w-2.5 h-2.5" />}
                            {isDone
                              ? 'Selesai'
                              : isOverdue
                              ? formatLateDurationLabel(sched.deadlineMs)
                              : isToday
                              ? 'Hari Ini'
                              : 'Terjadwal'}
                          </span>
                        </div>

                        <p className={`text-[11px] ${t.textSec} leading-snug`}>{sched.notes}</p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/10 dark:border-white/10 text-[10px]">
                          <div className={`space-y-0.5 ${t.textSec}`}>
                            <p>
                              Jadwal: <strong className="font-mono">{sched.scheduledDate}</strong> •
                              Batas Waktu:{' '}
                              <strong className={isOverdue ? 'text-red-700 dark:text-red-400 font-mono' : 'font-mono'}>
                                {sched.dueDate} {sched.dueTime} WIB
                              </strong>
                            </p>
                            {isOverdue && (
                              <p className="text-red-700 dark:text-red-400 font-semibold">
                                Terlambat — otomatis dikirim ke Notif Khusus Pekerjaan Admin
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleWorkSchedule(sched.id, !isDone)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                                isDone
                                  ? `${t.border} ${t.surfaceVar}`
                                  : 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-emerald-600/35'
                              }`}
                            >
                              {isDone ? 'Buka Lagi' : 'Selesaikan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openProfileModal(sched.companyId)}
                              className={`text-[10px] font-bold ${t.primary}`}
                            >
                              Profil PT
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {pendingFollowUps.length > 0 && (
                <div className={`p-3 rounded-2xl border ${t.border} ${t.surface} space-y-2`}>
                  <button
                    type="button"
                    onClick={() => setShowLegacyFollowUps((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-bold"
                  >
                    <span>Catatan Follow-up Aktivitas PT ({pendingFollowUps.length})</span>
                    <span className={`text-[10px] ${t.primary}`}>
                      {showLegacyFollowUps ? 'Sembunyikan' : 'Tampilkan'}
                    </span>
                  </button>
                  {showLegacyFollowUps && (
                    <div className="space-y-1.5 pt-1">
                      {companies
                        .filter((c) => !c.isArchived)
                        .flatMap((c) =>
                          c.activities
                            .filter((a) => a.activityType === 'Follow-up' || a.nextFollowUpDate)
                            .map((a) => ({ comp: c, act: a }))
                        )
                        .map(({ comp, act }) => (
                          <div
                            key={`${comp.id}-${act.id}`}
                            className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} flex items-start gap-2`}
                          >
                            <input
                              type="checkbox"
                              checked={act.isFollowUpDone}
                              onChange={(e) => onToggleFollowUp(comp.id, act.id, e.target.checked)}
                              className="mt-1 accent-[#9A6B3F]"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-[11px] font-bold">{comp.ptName}</p>
                              <p className={`text-[10px] ${act.isFollowUpDone ? 'line-through opacity-60' : ''}`}>
                                [{act.channel}] {act.summary}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => openProfileModal(comp.id)}
                              className={`text-[10px] font-bold ${t.primary}`}
                            >
                              Profil
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ADD / EDIT COMPANY MODAL */}
      {showAddEditModal && (
        <AddOrEditB2bModal
          key={editingCompany ? `edit-${editingCompany.id}` : 'create-new'}
          t={t}
          products={products}
          existingCompanies={companies}
          internalStaffUsers={internalStaffUsers}
          loyaltyConfig={loyaltyConfig}
          initialCompany={editingCompany}
          savedDraft={editingCompany ? null : b2bDraft}
          defaultStaff={currentStaffId}
          capturedUtm={capturedUtm}
          onClose={() => setShowAddEditModal(false)}
          onOpenExistingCompany={(comp, openOrder) => {
            setShowAddEditModal(false);
            openProfileModal(comp.id, false, openOrder);
          }}
          onAutoSaveDraft={(draft) => {
            if (!editingCompany) onSaveDraft(draft);
          }}
          onSubmit={(payload, initialSchedule) => {
            if (editingCompany) {
              onUpdateCompany(editingCompany.id, payload);
              onShowToast(`Perusahaan ${payload.ptName} berhasil diperbarui!`);
            } else {
              onAddCompany(payload, initialSchedule);
              onSaveDraft(null);
              onShowToast(
                initialSchedule
                  ? `${payload.ptName} & jadwal Tim ${initialSchedule.picUsername} berhasil disimpan!`
                  : `${payload.ptName} ditambahkan ke Prospek Perusahaan!`
              );
            }
            setShowAddEditModal(false);
          }}
        />
      )}

      {/* COMPANY DETAIL MODAL */}
      {detailCompany && (
        <B2bDetailModal
          key={`${detailCompany.id}-${openDiscountInProfile ? 'disc' : 'v'}-${openOrderInProfile ? 'ord' : 'v'}`}
          t={t}
          isAdmin={isAdmin}
          company={detailCompany}
          products={products}
          loyaltyConfig={loyaltyConfig}
          currentStaffId={currentStaffId}
          initialOpenDiscount={openDiscountInProfile}
          initialOpenOrder={openOrderInProfile}
          onDbUpdated={onDbUpdated}
          onShowToast={onShowToast}
          onClose={() => {
            setDetailCompanyId(null);
            setOpenDiscountInProfile(false);
            setOpenOrderInProfile(false);
          }}
          onEdit={() => {
            const target = detailCompany;
            setDetailCompanyId(null);
            setOpenDiscountInProfile(false);
            setOpenOrderInProfile(false);
            openEditDialog(target);
          }}
          onUpdateStatus={(status) => {
            onUpdateCompany(detailCompany.id, { prospectStatus: status });
            onShowToast(`Status prospek diperbarui ke ${status}`);
          }}
          onUpdateCompany={(patch) => {
            onUpdateCompany(detailCompany.id, patch);
          }}
          onUpdateB2bOrder={onUpdateB2bOrder}
          onDeleteB2bOrder={onDeleteB2bOrder}
          onConvertToCustomer={(approvedAtIso) => {
            onConvertToCustomer(detailCompany.id, approvedAtIso);
            onShowToast(
              `${detailCompany.ptName} resmi menjadi Klien Resmi (Disetujui: ${formatIsoDateDisplay(
                approvedAtIso
              )})!`
            );
          }}
          onAddOrder={(orderPayload) => {
            onAddB2bOrder(detailCompany.id, orderPayload);
            onShowToast(
              `Pembelian ${orderPayload.qty}x ${orderPayload.productName} untuk ${detailCompany.ptName} berhasil disimpan!`
            );
          }}
          onToggleArchive={() => {
            onUpdateCompany(detailCompany.id, { isArchived: !detailCompany.isArchived });
            onShowToast(
              detailCompany.isArchived
                ? `${detailCompany.ptName} dipulihkan dari arsip`
                : `${detailCompany.ptName} diarsipkan`
            );
          }}
          onAddPic={(pic) => {
            const nextId = detailCompany.pics.reduce((m, p) => Math.max(m, p.id), 0) + 1;
            onUpdateCompany(detailCompany.id, {
              pics: [...detailCompany.pics, { ...pic, id: nextId }],
            });
            onShowToast(`Kontak ${pic.fullName} ditambahkan!`);
          }}
          onDeletePic={(picId) => {
            onUpdateCompany(detailCompany.id, {
              pics: detailCompany.pics.filter((p) => p.id !== picId),
            });
            onShowToast('Kontak dihapus');
          }}
          onAddActivity={(act) => {
            onAddActivity(detailCompany.id, act);
            onShowToast('Aktivitas / Follow-up tersimpan!');
          }}
          onToggleFollowUp={(actId, done) =>
            onToggleFollowUp(detailCompany.id, actId, done)
          }
          onApplyDiscount={(payload) => {
            onApplyCompanyDiscount(detailCompany.id, payload);
            onShowToast(
              `Diskon langsung diterapkan ke ${detailCompany.ptName} (Harga Net: ${formatIdr(
                payload.discountedValueIdr
              )})!`
            );
          }}
          onClearDiscount={() => {
            onClearCompanyDiscount(detailCompany.id);
            onShowToast(`Diskon ${detailCompany.ptName} dihapus.`);
          }}
        />
      )}
    </div>
  );
}

function AddOrEditB2bModal({
  t,
  products,
  existingCompanies,
  internalStaffUsers,
  loyaltyConfig,
  initialCompany,
  savedDraft,
  defaultStaff,
  capturedUtm,
  onClose,
  onOpenExistingCompany,
  onAutoSaveDraft,
  onSubmit,
}: {
  t: ThemeTokens;
  products: StoreProduct[];
  existingCompanies: B2bCompany[];
  internalStaffUsers: InternalStaffUserOption[];
  loyaltyConfig?: LoyaltyConfig;
  initialCompany: B2bCompany | null;
  savedDraft: B2bCompanyDraft | null;
  defaultStaff: string;
  capturedUtm?: UtmParams | null;
  onClose: () => void;
  onOpenExistingCompany: (comp: B2bCompany, openOrder: boolean) => void;
  onAutoSaveDraft: (draft: B2bCompanyDraft | null) => void;
  onSubmit: (
    data: Omit<B2bCompany, 'id' | 'createdAt' | 'activities'>,
    initialSchedule?: InitialCompanyScheduleInput
  ) => void;
}) {
  const isCreate = !initialCompany;
  const seed = initialCompany || savedDraft;
  const useDummyTemplate = !initialCompany && !savedDraft;

  const tierRules = loyaltyConfig?.tierRules || DEFAULT_LOYALTY_CONFIG.tierRules;
  const getTierRuleDiscount = (tier: LoyaltyTier): number => {
    const found = tierRules.find((r) => normalizeLoyaltyTier(r.tier) === tier);
    if (found) return found.discountPercent;
    return tier === 'Gold' ? 15 : tier === 'Silver' ? 7 : tier === 'Copper' ? 3 : 0;
  };

  const resolveValidInternalPic = (candidate?: string): string => {
    const clean = (candidate || '').trim();
    const matched = internalStaffUsers.find(
      (u) => u.identifier.toUpperCase() === clean.toUpperCase()
    );
    if (matched) return matched.identifier;
    const defMatch = internalStaffUsers.find(
      (u) => u.identifier.toUpperCase() === defaultStaff.toUpperCase()
    );
    return defMatch?.identifier || internalStaffUsers[0]?.identifier || defaultStaff;
  };

  const defaultProdPrice = products[0] ? getEffectivePrice(products[0]) : 3650000;
  const defaultProdName = products[0]?.name || 'Meja Kerja Eksekutif Ruangrupa';

  const [ptName, setPtName] = useState(
    seed?.ptName || (useDummyTemplate ? 'PT Mandala Konstruksi Jakarta' : '')
  );
  const [brandName, setBrandName] = useState(
    seed?.brandName || (useDummyTemplate ? 'Mandala Group' : '')
  );
  const [industry, setIndustry] = useState(seed?.industry || 'Furniture & Pengembang Residensial');
  const [address, setAddress] = useState(
    seed?.address || (useDummyTemplate ? 'Jl. Prof. Dr. Satrio Kav. 18, Kuningan' : '')
  );
  const [city, setCity] = useState<string>(() => {
    const norm = normalizeJakartaCity(seed?.city);
    return norm || 'Jakarta Selatan';
  });
  const [province, setProvince] = useState('DKI Jakarta');
  const [country, setCountry] = useState(seed?.country || 'Indonesia');
  const [website, setWebsite] = useState(
    seed?.website || (useDummyTemplate ? 'https://mandalakonstruksi.co.id' : '')
  );
  const [companyPhone, setCompanyPhone] = useState(
    seed?.companyPhone || (useDummyTemplate ? '021-5790-4411' : '')
  );
  const [companyEmail, setCompanyEmail] = useState(
    seed?.companyEmail || (useDummyTemplate ? 'procurement.mandala@gmail.com' : '')
  );
  const [npwp, setNpwp] = useState(
    seed?.npwp || (useDummyTemplate ? '01.845.229.3-012.000' : '')
  );
  const [companySize, setCompanySize] = useState(seed?.companySize || '10 - 50 Karyawan');

  const [leadSource, setLeadSource] = useState(seed?.leadSource || 'Outbound Sales');
  const [customerSource, setCustomerSource] = useState<CustomerSource>(() => {
    if (seed?.customerSource && CUSTOMER_SOURCES.includes(seed.customerSource)) {
      return seed.customerSource;
    }
    if (capturedUtm?.utm_source && isCreate) {
      return inferCustomerSourceFromLeadSource(capturedUtm.utm_source);
    }
    return useDummyTemplate ? 'Google' : 'Belum Diketahui';
  });
  const [firstTouchAttribution, setFirstTouchAttribution] = useState(
    seed?.firstTouchAttribution || capturedUtm?.utm_source || (useDummyTemplate ? 'Website Form' : '')
  );
  const [lastTouchAttribution, setLastTouchAttribution] = useState(
    seed?.lastTouchAttribution || (useDummyTemplate ? 'WhatsApp Sales B2B' : '')
  );
  const [campaignName, setCampaignName] = useState(
    seed?.campaignName || capturedUtm?.utm_campaign || (useDummyTemplate ? 'B2B Furnitur Q4' : '')
  );
  const [interestedProduct, setInterestedProduct] = useState(
    seed?.interestedProduct || `20x ${defaultProdName}`
  );
  const [estimatedValueText, setEstimatedValueText] = useState(
    initialCompany
      ? String(initialCompany.estimatedValueIdr || '')
      : savedDraft?.estimatedValueText || String(20 * defaultProdPrice)
  );

  // Consultancy package helper + Tier selection (Reguler, Bronze, Silver, Gold)
  const [selectedProdId, setSelectedProdId] = useState<number>(products[0]?.id || 1);
  const [selectedProdQty, setSelectedProdQty] = useState<number>(20);
  const initialSelectedTier: LoyaltyTier = (() => {
    if (initialCompany?.loyaltyTier) return normalizeLoyaltyTier(initialCompany.loyaltyTier);
    if (savedDraft?.tier) return normalizeLoyaltyTier(savedDraft.tier);
    const pct = initialCompany?.discountPercent ?? savedDraft?.discountPercent ?? 0;
    if (pct >= 15) return 'Gold';
    if (pct >= 7) return 'Silver';
    if (pct >= 3) return 'Copper';
    return useDummyTemplate ? 'Copper' : 'Reguler';
  })();
  const [selectedTier, setSelectedTier] = useState<LoyaltyTier>(initialSelectedTier);
  const [discountPercent, setDiscountPercent] = useState<number>(() =>
    getTierRuleDiscount(initialSelectedTier)
  );
  const [discountFixedText, setDiscountFixedText] = useState<string>('');
  const [discountCode, setDiscountCode] = useState<string>(
    initialCompany?.discountCode ||
      savedDraft?.discountCode ||
      `B2B-${getLoyaltyTierDisplayLabel(initialSelectedTier).toUpperCase()}`
  );
  const [discountNote, setDiscountNote] = useState<string>(
    initialCompany?.discountNote ||
      savedDraft?.discountNote ||
      `Diskon otomatis Tier ${getLoyaltyTierDisplayLabel(initialSelectedTier)} (${getTierRuleDiscount(
        initialSelectedTier
      )}%)`
  );

  const handleSelectB2bTier = (tier: LoyaltyTier) => {
    const pct = getTierRuleDiscount(tier);
    const label = getLoyaltyTierDisplayLabel(tier);
    setSelectedTier(tier);
    setDiscountPercent(pct);
    setDiscountFixedText('');
    setDiscountCode(`B2B-${label.toUpperCase()}`);
    setDiscountNote(`Diskon otomatis Tier ${label} (${pct}%)`);
  };

  const [cooperationNotes, setCooperationNotes] = useState(
    seed?.cooperationNotes ||
      (useDummyTemplate ? 'Pengadaan batch furnitur proyek B2B (MOQ minimal 20 unit per item).' : '')
  );
  const [assignedStaff, setAssignedStaff] = useState(() =>
    resolveValidInternalPic(seed?.assignedStaff || defaultStaff)
  );
  const [prospectStatus, setProspectStatus] = useState<B2bProspectStatus>(
    seed?.prospectStatus ? normalizeB2bProspectStatus(seed.prospectStatus) : 'Interest'
  );
  const [initialNote, setInitialNote] = useState(
    seed?.initialCommunicationNote ||
      (useDummyTemplate ? 'Follow-up presentasi katalog & konfirmasi kontrak pengadaan.' : '')
  );

  // Optional initial schedule when adding a new client
  const [createInitialSchedule, setCreateInitialSchedule] = useState<boolean>(isCreate);
  const [initSchedAgenda, setInitSchedAgenda] = useState<string>('Pengajuan Pertemuan');
  const [initSchedDate, setInitSchedDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [initSchedDueTime, setInitSchedDueTime] = useState<string>('17:00');
  const [initSchedNotes, setInitSchedNotes] = useState<string>('');

  const [pics, setPics] = useState<Omit<B2bPic, 'id'>[]>(
    initialCompany?.pics.length
      ? initialCompany.pics.map(({ id: _id, ...rest }) => rest)
      : savedDraft?.pics?.length
      ? savedDraft.pics
      : [
          {
            fullName: 'Hendra Wijaya',
            jobTitle: 'Procurement Manager',
            department: 'Pengadaan',
            whatsappPhone: '081299884411',
            email: 'hendra.mandala@gmail.com',
            relationshipNotes: 'Kontak utama pengadaan proyek',
            isPrimary: true,
          },
        ]
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoSaveRef = useRef(onAutoSaveDraft);
  autoSaveRef.current = onAutoSaveDraft;

  const selectedProductObj = useMemo(
    () => products.find((p) => p.id === selectedProdId) || products[0] || null,
    [products, selectedProdId]
  );

  const grossDealValue = Number(estimatedValueText.replace(/\D/g, '')) || 0;
  const fixedDiscountValue = 0;
  const liveDiscountBreakdown = useMemo(
    () => computeDiscountBreakdown(grossDealValue, discountPercent, fixedDiscountValue),
    [grossDealValue, discountPercent, fixedDiscountValue]
  );

  const handleFillFromProduct = () => {
    if (!selectedProductObj) return;
    const qty = Math.max(20, selectedProdQty);
    setSelectedProdQty(qty);
    const total = qty * getEffectivePrice(selectedProductObj);
    setInterestedProduct(`${qty}x ${selectedProductObj.name}`);
    setEstimatedValueText(String(total));
  };

  useEffect(() => {
    if (!isCreate) return;
    const hasMeaningfulInput =
      ptName.trim() !== '' ||
      brandName.trim() !== '' ||
      city.trim() !== '' ||
      companyPhone.trim() !== '' ||
      companyEmail.trim() !== '' ||
      estimatedValueText.trim() !== '' ||
      discountPercent > 0 ||
      discountFixedText.trim() !== '' ||
      pics.some((p) => p.fullName.trim() !== '' || p.whatsappPhone.trim() !== '');

    if (!hasMeaningfulInput) return;

    const timer = window.setTimeout(() => {
      autoSaveRef.current({
        ptName,
        brandName,
        industry,
        address,
        city,
        province,
        country,
        website,
        companyPhone,
        companyEmail,
        npwp,
        companySize,
        leadSource,
        customerSource,
        firstTouchAttribution,
        lastTouchAttribution,
        campaignName,
        interestedProduct,
        businessNeeds: '',
        estimatedValueText,
        discountPercent,
        discountFixedText,
        discountCode,
        discountNote,
        tier: selectedTier,
        cooperationNotes,
        assignedStaff,
        prospectStatus,
        initialCommunicationNote: initialNote,
        pics,
      });
    }, 650);

    return () => window.clearTimeout(timer);
  }, [
    isCreate,
    ptName,
    brandName,
    industry,
    address,
    city,
    province,
    country,
    website,
    companyPhone,
    companyEmail,
    npwp,
    companySize,
    leadSource,
    customerSource,
    firstTouchAttribution,
    lastTouchAttribution,
    campaignName,
    interestedProduct,
    estimatedValueText,
    discountPercent,
    discountFixedText,
    discountCode,
    discountNote,
    selectedTier,
    cooperationNotes,
    assignedStaff,
    prospectStatus,
    initialNote,
    pics,
  ]);

  const handleSave = () => {
    const validCity = normalizeJakartaCity(city);
    if (!ptName.trim() || !industry.trim() || !validCity) {
      setErrorMsg('Harap lengkapi Nama PT / Perusahaan, Industri, dan Wilayah DKI Jakarta (*).');
      return;
    }
    const validPics = pics.filter((p) => p.fullName.trim() && p.whatsappPhone.trim());
    if (validPics.length === 0) {
      setErrorMsg('Harap isi minimal 1 Kontak Utama (Nama Lengkap & No. WhatsApp/Telepon) (*).');
      return;
    }
    const validStaff = internalStaffUsers.find(
      (u) => u.identifier.toUpperCase() === assignedStaff.trim().toUpperCase()
    );
    if (!validStaff) {
      setErrorMsg('Pilih Tim Penanggung Jawab dari daftar username tim internal yang terdaftar (*).');
      return;
    }

    const nextEstimated = Number(estimatedValueText.replace(/\D/g, '')) || 0;
    const tierPct = getTierRuleDiscount(selectedTier);
    const tierLabel = getLoyaltyTierDisplayLabel(selectedTier);
    const hasTierDisc = tierPct > 0;
    const nextBreakdown = computeDiscountBreakdown(nextEstimated, tierPct, 0);

    const schedulePayload: InitialCompanyScheduleInput | undefined =
      isCreate && createInitialSchedule
        ? {
            picUsername: validStaff.identifier,
            activityTitle: initSchedAgenda.trim() || 'Pengajuan Pertemuan',
            notes:
              initSchedNotes.trim() ||
              `Jadwal awal ${initSchedAgenda.trim() || 'Pengajuan Pertemuan'} bersama ${ptName.trim()}`,
            scheduledDate: initSchedDate || new Date().toISOString().slice(0, 10),
            dueDate: initSchedDate || new Date().toISOString().slice(0, 10),
            dueTime: initSchedDueTime || '17:00',
          }
        : undefined;

    setErrorMsg(null);
    onSubmit(
      {
        ptName: ptName.trim(),
        brandName: brandName.trim(),
        industry: industry.trim(),
        address: address.trim() || '-',
        city: validCity,
        province: 'DKI Jakarta',
        country: country.trim() || 'Indonesia',
        website: website.trim(),
        companyPhone: companyPhone.trim() || validPics[0].whatsappPhone.trim(),
        companyEmail: companyEmail.trim() || validPics[0].email.trim() || '-',
        npwp: npwp.trim(),
        companySize: companySize.trim(),
        leadSource: leadSource.trim() || customerSource,
        customerSource,
        firstTouchAttribution: firstTouchAttribution.trim() || customerSource,
        lastTouchAttribution: lastTouchAttribution.trim() || customerSource,
        campaignName: campaignName.trim(),
        utmParams: initialCompany?.utmParams || capturedUtm || undefined,
        sourceHistory: initialCompany?.sourceHistory || [],
        loyaltyTier: selectedTier,
        loyaltyDiscountPercent: tierPct,
        interestedProduct: interestedProduct.trim(),
        businessNeeds: initialCompany?.businessNeeds || '',
        estimatedValueIdr: nextEstimated,
        discountPercent: tierPct,
        discountFixedIdr: 0,
        discountCode: hasTierDisc ? `B2B-${tierLabel.toUpperCase()}` : undefined,
        discountNote: hasTierDisc
          ? `Diskon otomatis Tier ${tierLabel} (${tierPct}%)`
          : undefined,
        discountedValueIdr: hasTierDisc ? nextBreakdown.net : nextEstimated,
        cooperationNotes: cooperationNotes.trim(),
        assignedStaff: validStaff.identifier,
        prospectStatus,
        initialCommunicationNote: initialNote.trim(),
        isCustomer: initialCompany?.isCustomer ?? false,
        isArchived: initialCompany?.isArchived ?? false,
        convertedAt: initialCompany?.convertedAt,
        convertedBy: initialCompany?.convertedBy,
        pics: validPics.map((p, idx) => ({
          ...p,
          id: initialCompany?.pics[idx]?.id || Date.now() + idx,
          isPrimary: idx === 0,
        })),
      },
      schedulePayload
    );
  };

  return (
    <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3">
      <div
        className={`w-full max-w-lg max-h-[88dvh] rounded-2xl border ${t.border} ${t.surface} flex flex-col overflow-hidden shadow-2xl`}
      >
        <div className={`px-4 py-3 border-b ${t.border} flex items-center justify-between gap-2 shrink-0`}>
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              title="Kembali"
              aria-label="Kembali"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h3 className="text-sm font-bold truncate">
              {isCreate ? 'Tambah Klien (Add Company)' : 'Edit Perusahaan'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            title="Kembali / Tutup"
            aria-label="Kembali / Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3 text-xs">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-red-500/12 border border-red-500/40 text-red-700 dark:text-red-400 text-[11px]">
              {errorMsg}
            </div>
          )}

          <p className={`text-[11px] font-bold uppercase tracking-wider ${t.primary}`}>
            A. Informasi Perusahaan
          </p>
          <input
            value={ptName}
            onChange={(e) => setPtName(e.target.value)}
            placeholder="Nama PT / Perusahaan *"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
          />
          {isCreate &&
            (() => {
              const qKey = normalizeCompanyKey(ptName);
              if (qKey.length < 3) return null;
              const matched = existingCompanies.find((c) => {
                const cKey = normalizeCompanyKey(c.ptName);
                const bKey = normalizeCompanyKey(c.brandName || '');
                return (
                  cKey === qKey ||
                  (bKey && bKey === qKey) ||
                  (qKey.length >= 5 && (cKey.includes(qKey) || qKey.includes(cKey)))
                );
              });
              if (!matched) return null;
              return matched.isCustomer ? (
                <div className="p-2.5 rounded-xl bg-emerald-500/12 border border-emerald-600/40 space-y-1.5">
                  <p className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">
                    Perusahaan Sudah Terdaftar &amp; Resmi Jadi Klien: {matched.ptName}
                  </p>
                  <p className={`text-[10px] ${t.textSec}`}>
                    Disetujui: {matched.approvedAt || matched.convertedAt || '-'} • Tim internal
                    dapat langsung menginput kontrak konsultansi ke profil perusahaan ini tanpa
                    membuat data baru.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenExistingCompany(matched, true)}
                    className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold flex items-center justify-center gap-1"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Langsung Input Kontrak ke Klien Ini
                  </button>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-600/40 space-y-1.5">
                  <p className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                    Perusahaan Sudah Ada di Prospek: {matched.ptName}
                  </p>
                  <p className={`text-[10px] ${t.textSec}`}>
                    Status saat ini masih Prospek ({matched.prospectStatus}). Kontrak resmi tidak
                    dapat ditambahkan sebelum perusahaan disetujui menjadi Klien Resmi.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenExistingCompany(matched, false)}
                    className="w-full py-1.5 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] text-[11px] font-extrabold"
                  >
                    Buka Profil Prospek
                  </button>
                </div>
              );
            })()}
          <input
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="Nama Brand / Grup Furniture"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            >
              {[
                'Furniture & Pengembang Residensial',
                'Hotel & Hospitality',
                'Korporasi & Perkantoran',
                'Ritel & Pusat Perbelanjaan',
                'Kawasan Industri & Logistik',
                'Arsitektur & Tata Ruang',
                'Kesehatan & Pendidikan',
                'Lainnya',
              ].map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <select
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                setProvince('DKI Jakarta');
              }}
              aria-label="Wilayah DKI Jakarta"
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            >
              {JAKARTA_AREAS.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          </div>
          <input
            value={province}
            readOnly
            aria-label="Provinsi"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.surfaceVar} opacity-80 cursor-not-allowed`}
          />
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Alamat Lengkap Perusahaan"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={companyPhone}
              onChange={(e) => setCompanyPhone(e.target.value)}
              placeholder="Telepon Perusahaan"
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            />
            <input
              value={companyEmail}
              onChange={(e) => setCompanyEmail(e.target.value)}
              placeholder="Email Perusahaan"
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Negara"
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            />
            <input
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="Website (opsional)"
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={npwp}
              onChange={(e) => setNpwp(e.target.value)}
              placeholder="NPWP (opsional)"
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            />
            <input
              value={companySize}
              onChange={(e) => setCompanySize(e.target.value)}
              placeholder="Skala Perusahaan"
              className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
            />
          </div>

          <div className="pt-2 border-t border-neutral-700/40 flex items-center justify-between">
            <p className={`text-[11px] font-bold uppercase tracking-wider ${t.primary}`}>
              B. Informasi Kontak ({pics.length})
            </p>
            <button
              onClick={() => setPics((prev) => [...prev, EMPTY_PIC(false)])}
              className={`text-[11px] font-bold flex items-center gap-1 ${t.primary}`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Kontak
            </button>
          </div>

          {pics.map((pic, idx) => (
            <div key={idx} className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold">Kontak #{idx + 1}</span>
                {pics.length > 1 && (
                  <button
                    onClick={() => setPics((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-400 p-0.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <input
                value={pic.fullName}
                onChange={(e) =>
                  setPics((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, fullName: e.target.value } : item))
                  )
                }
                placeholder="Nama Lengkap Kontak *"
                className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={pic.jobTitle}
                  onChange={(e) =>
                    setPics((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, jobTitle: e.target.value } : item))
                    )
                  }
                  placeholder="Jabatan"
                  className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <input
                  value={pic.whatsappPhone}
                  onChange={(e) =>
                    setPics((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, whatsappPhone: e.target.value } : item
                      )
                    )
                  }
                  placeholder="No. WhatsApp *"
                  className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
              </div>
              <input
                value={pic.email}
                onChange={(e) =>
                  setPics((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, email: e.target.value } : item))
                  )
                }
                placeholder="Email Kontak"
                className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
              />
            </div>
          ))}

          <p className={`text-[11px] font-bold uppercase tracking-wider pt-2 ${t.primary}`}>
            C. Estimasi Kontrak, Diskon Retainer &amp; Status Prospek
          </p>
          <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2`}>
            <p className={`text-[10.5px] font-bold uppercase tracking-wider ${t.primary}`}>
              Sumber Customer &amp; Atribusi
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className={`text-[10px] font-bold ${t.textSec}`}>
                  Sumber Customer *
                </span>
                <select
                  value={customerSource}
                  onChange={(e) => setCustomerSource(e.target.value as CustomerSource)}
                  className={`w-full px-3 py-2 rounded-xl border border-[#9A6B3F]/60 ${t.inputBg} font-semibold`}
                >
                  {CUSTOMER_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className={`text-[10px] font-semibold ${t.textSec}`}>Kampanye Pemasaran</span>
                <input
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  placeholder="cth: Pameran Furniture Jakarta Q4"
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className={`text-[10px] font-semibold ${t.textSec}`}>First Touch Attribution</span>
                <input
                  value={firstTouchAttribution}
                  onChange={(e) => setFirstTouchAttribution(e.target.value)}
                  placeholder="Kontak awal (cth: Instagram Ads)"
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
                />
              </label>
              <label className="space-y-1">
                <span className={`text-[10px] font-semibold ${t.textSec}`}>Last Touch Attribution</span>
                <input
                  value={lastTouchAttribution}
                  onChange={(e) => setLastTouchAttribution(e.target.value)}
                  placeholder="Kontak sebelum deal (cth: WhatsApp Kontak)"
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
                />
              </label>
            </div>
            {capturedUtm && (capturedUtm.utm_source || capturedUtm.utm_campaign) && (
              <p className={`text-[10px] font-mono ${t.textSec}`}>
                UTM Terdeteksi: source={capturedUtm.utm_source || '-'} · medium=
                {capturedUtm.utm_medium || '-'} · campaign={capturedUtm.utm_campaign || '-'}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className={`text-[10px] font-semibold ${t.textSec}`}>Catatan Sumber Lead Internal</span>
              <input
                value={leadSource}
                onChange={(e) => setLeadSource(e.target.value)}
                placeholder="Catatan internal"
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
              />
            </label>
            <label className="space-y-1">
              <span className={`text-[10px] font-bold ${t.primary}`}>
                Penanggung Jawab Tim Internal (Username Tim) *
              </span>
              <select
                value={assignedStaff}
                onChange={(e) => setAssignedStaff(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border border-[#9A6B3F]/60 ${t.inputBg} font-semibold`}
              >
                {internalStaffUsers.map((u) => (
                  <option key={u.identifier} value={u.identifier}>
                    {u.identifier} — {u.fullName}
                    {u.department ? ` (${u.department})` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {isCreate && (
            <div className={`p-3 rounded-xl border border-[#9A6B3F]/40 ${t.surfaceVar} space-y-2`}>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-[11px] font-extrabold flex items-center gap-1.5">
                  <Calendar className={`w-3.5 h-3.5 ${t.primary}`} />
                  Jadwal Awal Tim ({assignedStaff})
                </span>
                <input
                  type="checkbox"
                  checked={createInitialSchedule}
                  onChange={(e) => setCreateInitialSchedule(e.target.checked)}
                  className="accent-[#9A6B3F]"
                />
              </label>
              {createInitialSchedule && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <select
                      value={initSchedAgenda}
                      onChange={(e) => setInitSchedAgenda(e.target.value)}
                      className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[11px]`}
                    >
                      {SCHEDULE_AGENDAS.map((ag) => (
                        <option key={ag} value={ag}>
                          {ag}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-1">
                      <input
                        type="date"
                        value={initSchedDate}
                        onChange={(e) => setInitSchedDate(e.target.value)}
                        className={`px-2 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[10.5px] font-mono`}
                      />
                      <input
                        type="time"
                        value={initSchedDueTime}
                        onChange={(e) => setInitSchedDueTime(e.target.value)}
                        className={`px-2 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[10.5px] font-mono`}
                      />
                    </div>
                  </div>
                  <input
                    value={initSchedNotes}
                    onChange={(e) => setInitSchedNotes(e.target.value)}
                    placeholder="Catatan jadwal awal (cth: Pengajuan pertemuan hari ini pukul 14:00)"
                    className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[11px]`}
                  />
                </div>
              )}
            </div>
          )}

          {selectedProductObj && (
            <div className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2`}>
              <p className="text-[10px] font-bold flex items-center gap-1">
                <Calculator className={`w-3 h-3 ${t.primary}`} />
                Hitung Nilai Paket Konsultansi Ruangrupa Otomatis (Opsional)
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(Number(e.target.value))}
                  className={`col-span-2 px-2 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[11px]`}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatIdr(getEffectivePrice(p))})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={20}
                  max={5000}
                  value={selectedProdQty}
                  onChange={(e) => setSelectedProdQty(Math.max(20, Number(e.target.value) || 20))}
                  placeholder="Min. 20"
                  className={`px-2 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[11px] font-mono`}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[10px] font-mono ${t.textSec}`}>
                  Subtotal (MOQ 20): {formatIdr(Math.max(20, selectedProdQty) * getEffectivePrice(selectedProductObj))}
                </span>
                <button
                  type="button"
                  onClick={handleFillFromProduct}
                  className="px-2.5 py-1 rounded-lg bg-[#2B2620] text-[#FAF8F4] text-[10px] font-bold"
                >
                  Terapkan Nilai Paket
                </button>
              </div>
            </div>
          )}

          <input
            value={interestedProduct}
            onChange={(e) => setInterestedProduct(e.target.value)}
            placeholder="Produk Furnitur atau Paket Interior yang Diminati (Min. 20 unit)"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
          />
          <input
            value={estimatedValueText}
            onChange={(e) => setEstimatedValueText(e.target.value.replace(/\D/g, ''))}
            placeholder="Estimasi Nilai Kontrak / Kerja Sama (IDR), misal: 185000000"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} font-mono`}
          />

          {/* Automatic Tier Selection (Reguler, Bronze, Silver, Gold) */}
          <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold flex items-center gap-1">
                <BadgePercent className={`w-3.5 h-3.5 ${t.primary}`} />
                Pemilihan Tier Diskon B2B (Otomatis Sesuai Ketentuan)
              </p>
              <span className={`text-[10px] font-mono font-bold ${t.primary}`}>
                Tier {getLoyaltyTierDisplayLabel(selectedTier)} ({discountPercent}%)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(['Reguler', 'Copper', 'Silver', 'Gold'] as LoyaltyTier[]).map((tierVal) => {
                const label = getLoyaltyTierDisplayLabel(tierVal);
                const pct = getTierRuleDiscount(tierVal);
                const active = selectedTier === tierVal;
                return (
                  <button
                    key={tierVal}
                    type="button"
                    onClick={() => handleSelectB2bTier(tierVal)}
                    className={`p-2 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F] shadow-sm'
                        : `${t.border} ${t.inputBg} hover:border-[#9A6B3F]/60`
                    }`}
                  >
                    <p className="text-[11px] font-extrabold">{label}</p>
                    <p className={`text-[10px] font-mono ${active ? 'text-[#FAF8F4]/90' : t.textSec}`}>
                      Diskon {pct}%
                    </p>
                  </button>
                );
              })}
            </div>
            <p className={`text-[10px] ${t.textSec}`}>
              Diskon dihitung otomatis sesuai ketentuan tier B2B (Reguler 0%, Bronze 3%, Silver 7%, Gold 15%).
            </p>
            <div className="pt-1.5 border-t border-black/10 dark:border-white/10 space-y-0.5 text-[11px]">
              <div className="flex justify-between">
                <span className={t.textSec}>Nilai Bruto</span>
                <span className="font-mono">{formatIdr(liveDiscountBreakdown.gross)}</span>
              </div>
              <div className="flex justify-between text-amber-700 dark:text-amber-400">
                <span>Potongan Tier {getLoyaltyTierDisplayLabel(selectedTier)} ({discountPercent}%)</span>
                <span className="font-mono">- {formatIdr(liveDiscountBreakdown.totalCut)}</span>
              </div>
              <div className="flex justify-between text-xs font-extrabold">
                <span>Harga Akhir Otomatis</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400">
                  {formatIdr(liveDiscountBreakdown.net)}
                </span>
              </div>
            </div>
          </div>

          <input
            value={cooperationNotes}
            onChange={(e) => setCooperationNotes(e.target.value)}
            placeholder="Catatan Kerja Sama / Ruang Lingkup Proyek"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
          />

          <div className="space-y-1.5">
            <span className={`text-[11px] font-semibold ${t.textSec}`}>Status Jual Beli Furniture:</span>
            <div className="flex flex-wrap gap-1.5">
              {B2B_PROSPECT_STATUSES.map((st) => (
                <button
                  key={st}
                  onClick={() => setProspectStatus(st)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                    prospectStatus === st
                      ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                      : `${t.border} ${t.surfaceVar}`
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <input
            value={initialNote}
            onChange={(e) => setInitialNote(e.target.value)}
            placeholder="Catatan komunikasi awal"
            className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg}`}
          />
        </div>

        <div className={`p-3 border-t ${t.border} flex gap-2 shrink-0`}>
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 py-2.5 rounded-xl border ${t.border} text-xs font-semibold flex items-center justify-center gap-1`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold shadow-sm"
          >
            {isCreate ? 'Simpan Klien' : 'Simpan Perubahan'}
          </button>
        </div>
      </div>
    </div>
  );
}

function B2bDetailModal({
  t,
  isAdmin,
  company,
  products,
  loyaltyConfig,
  currentStaffId,
  initialOpenDiscount = false,
  initialOpenOrder = false,
  onDbUpdated,
  onShowToast,
  onClose,
  onEdit,
  onUpdateStatus,
  onUpdateCompany,
  onUpdateB2bOrder,
  onDeleteB2bOrder,
  onConvertToCustomer,
  onAddOrder,
  onToggleArchive,
  onAddPic,
  onDeletePic,
  onAddActivity,
  onToggleFollowUp,
  onApplyDiscount,
  onClearDiscount,
}: {
  t: ThemeTokens;
  isAdmin: boolean;
  company: B2bCompany;
  products: StoreProduct[];
  loyaltyConfig?: LoyaltyConfig;
  currentStaffId: string;
  initialOpenDiscount?: boolean;
  initialOpenOrder?: boolean;
  onDbUpdated?: (nextDb: RuangrupaCrmDatabase) => void;
  onShowToast: (msg: string) => void;
  onClose: () => void;
  onEdit: () => void;
  onUpdateStatus: (status: B2bProspectStatus) => void;
  onUpdateCompany: (patch: Partial<B2bCompany>) => void;
  onUpdateB2bOrder?: (
    companyId: number,
    orderId: number,
    patch: Partial<B2bCompanyOrder>
  ) => void;
  onDeleteB2bOrder?: (companyId: number, orderId: number) => void;
  onConvertToCustomer: (approvedAtIso: string) => void;
  onAddOrder: (
    order: Omit<B2bCompanyOrder, 'id' | 'orderNumber' | 'createdAt' | 'orderDateMs'>
  ) => void;
  onToggleArchive: () => void;
  onAddPic: (pic: Omit<B2bPic, 'id'>) => void;
  onDeletePic: (picId: number) => void;
  onAddActivity: (act: Omit<B2bActivity, 'id' | 'createdAt'>) => void;
  onToggleFollowUp: (actId: number, done: boolean) => void;
  onApplyDiscount: (payload: CompanyDiscountPayload) => void;
  onClearDiscount: () => void;
}) {
  const companyOrders = useMemo(() => company.orders || [], [company.orders]);
  const completedPaidCount = useMemo(
    () => (company.isCustomer ? companyOrders.filter((o) => isCompletedPaidOrder(o)).length : 0),
    [company.isCustomer, companyOrders]
  );
  const excludedCount = useMemo(
    () => (company.isCustomer ? Math.max(0, companyOrders.length - completedPaidCount) : 0),
    [company.isCustomer, companyOrders.length, completedPaidCount]
  );
  const tierInfo = useMemo(
    () =>
      company.isCustomer
        ? getB2bLoyaltyTier(completedPaidCount, loyaltyConfig)
        : {
            tier: 'Reguler' as const,
            discountPercent: 0,
            nextTier: 'Copper' as const,
            nextTierMinPurchases: 3,
            purchasesNeededForNextTier: 3,
          },
    [company.isCustomer, completedPaidCount, loyaltyConfig]
  );

  const [showPicForm, setShowPicForm] = useState(false);
  const [picName, setPicName] = useState('');
  const [picTitle, setPicTitle] = useState('');
  const [picPhone, setPicPhone] = useState('');
  const [picEmail, setPicEmail] = useState('');

  const [showActForm, setShowActForm] = useState(false);
  const [actChannel, setActChannel] = useState('WhatsApp');
  const [actSummary, setActSummary] = useState('');
  const [actDate, setActDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [approveDate, setApproveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [editingApproveDate, setEditingApproveDate] = useState(false);
  const [customApproveDateText, setCustomApproveDateText] = useState(
    () => company.approvedAt || new Date().toISOString().slice(0, 10)
  );

  // Client-only purchase input state (MOQ 20 + highest achieved B2B loyalty tier automatically)
  const [showOrderForm, setShowOrderForm] = useState(initialOpenOrder && company.isCustomer);
  const [ordProdId, setOrdProdId] = useState<number>(products[0]?.id || 1);
  const [ordQty, setOrdQty] = useState<number>(20);
  const [ordGrossText, setOrdGrossText] = useState<string>(() => {
    const p = products[0];
    return p ? String(20 * getEffectivePrice(p)) : '';
  });
  const [ordApplyLoyaltyDiscount, setOrdApplyLoyaltyDiscount] = useState<boolean>(
    company.isCustomer && tierInfo.discountPercent > 0
  );
  const [ordDate, setOrdDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [ordPayStatus, setOrdPayStatus] = useState<
    'Lunas' | 'Termin' | 'Termin B2B' | 'Menunggu Pembayaran' | 'Dibatalkan'
  >('Lunas');
  const [ordNotes, setOrdNotes] = useState<string>('Pengadaan furnitur proyek B2B (MOQ 20 unit)');

  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [editOrdDraft, setEditOrdDraft] = useState<{
    productName: string;
    qty: number;
    grossAmountIdr: number;
    discountPercent: number;
    paymentStatus: B2bCompanyOrder['paymentStatus'];
    orderDate: string;
    createdBy: string;
    notes: string;
  } | null>(null);

  const [showDiscountForm, setShowDiscountForm] = useState(initialOpenDiscount);
  const [baseValueText, setBaseValueText] = useState<string>(
    String(company.estimatedValueIdr || '')
  );
  const [prodIdForBase, setProdIdForBase] = useState<number>(products[0]?.id || 1);
  const [prodQtyForBase, setProdQtyForBase] = useState<number>(1);
  const [discPct, setDiscPct] = useState<number>(
    company.isCustomer ? tierInfo.discountPercent : 0
  );
  const [discCode, setDiscCode] = useState<string>(
    company.isCustomer ? `B2B-${tierInfo.tier.toUpperCase()}` : 'NON-B2B'
  );
  const [discNote, setDiscNote] = useState<string>(
    company.discountNote || `Penawaran Tier ${tierInfo.tier} (${tierInfo.discountPercent}%)`
  );

  const [showSourceOverride, setShowSourceOverride] = useState(false);
  const [editSourceVal, setEditSourceVal] = useState<CustomerSource>(
    company.customerSource || inferCustomerSourceFromLeadSource(company.leadSource)
  );
  const [editFirstTouch, setEditFirstTouch] = useState(company.firstTouchAttribution || '');
  const [editLastTouch, setEditLastTouch] = useState(company.lastTouchAttribution || '');
  const [editCampaign, setEditCampaign] = useState(company.campaignName || '');
  const [editSourceReason, setEditSourceReason] = useState('');
  const [sourceSaving, setSourceSaving] = useState(false);

  const discounted = hasCompanyDiscount(company);
  const netValue = getCompanyNetValue(company);
  const baseValueNum = Number(baseValueText.replace(/\D/g, '')) || 0;
  const quotationPricing = calculateB2bDiscountPricing({
    grossAmountIdr: baseValueNum,
    isCustomer: company.isCustomer,
    discountPercent: discPct,
  });
  const selectedBaseProd = useMemo(
    () => products.find((p) => p.id === prodIdForBase) || products[0] || null,
    [products, prodIdForBase]
  );
  const selectedOrdProd = useMemo(
    () => products.find((p) => p.id === ordProdId) || products[0] || null,
    [products, ordProdId]
  );
  const ordGrossNum = Number(ordGrossText.replace(/\D/g, '')) || 0;
  const ordPricing = calculateB2bDiscountPricing({
    grossAmountIdr: ordGrossNum,
    isCustomer: company.isCustomer,
    discountPercent: ordApplyLoyaltyDiscount ? tierInfo.discountPercent : 0,
  });

  return (
    <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3">
      <div
        className={`w-full max-w-lg max-h-[88dvh] rounded-2xl border ${t.border} ${t.surface} flex flex-col overflow-hidden shadow-2xl`}
      >
        <div className={`px-4 py-3 border-b ${t.border} flex items-center justify-between gap-2 shrink-0`}>
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              title="Kembali"
              aria-label="Kembali"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 pr-1">
              <h3 className="text-sm font-bold truncate">{company.ptName}</h3>
              <p className={`text-[10px] ${t.primary}`}>
                {company.isCustomer
                  ? `Customer B2B Resmi · Tier ${tierInfo.tier} (${tierInfo.discountPercent}%)`
                  : `Pipeline Furniture • ${company.prospectStatus}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10" title="Edit">
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              onClick={onToggleArchive}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              title={company.isArchived ? 'Pulihkan' : 'Arsipkan'}
            >
              <Archive className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              title="Kembali / Tutup"
              aria-label="Kembali / Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3 text-xs">
          {/* Profil Loyalitas B2B Perusahaan */}
          <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-1.5`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold flex items-center gap-1.5">
                <BadgePercent className={`w-4 h-4 ${t.primary}`} />
                Tingkatan Loyalitas B2B: {company.isCustomer ? `${tierInfo.tier} (${tierInfo.discountPercent}%)` : 'Belum Customer B2B (0%)'}
              </span>
              <span className="font-mono text-[10.5px] font-bold">
                {completedPaidCount}x pembelian sah
              </span>
            </div>
            {company.isCustomer ? (
              <p className={`text-[10.5px] ${t.textSec}`}>
                {tierInfo.nextTier
                  ? `Butuh ${tierInfo.purchasesNeededForNextTier} pembelian dibayar & selesai lagi untuk naik ke Tier ${tierInfo.nextTier}.`
                  : 'Telah mencapai tingkatan loyalitas tertinggi (Gold — Diskon 15%).'}
                {excludedCount > 0
                  ? ` (${excludedCount} transaksi batal/belum dibayar tidak dihitung.)`
                  : ''}
              </p>
            ) : (
              <p className={`text-[10.5px] ${t.textSec}`}>
                Diskon loyalitas hanya berlaku setelah disetujui (Approve) menjadi Customer B2B resmi.
              </p>
            )}
          </div>

          <div className={`p-3 rounded-xl ${t.surfaceVar} space-y-1`}>
            <p>
              <strong>Industri:</strong> {company.industry}
            </p>
            <p>
              <strong>Kota &amp; Provinsi:</strong> {company.city},{' '}
              {company.province || inferProvinceFromCity(company.city)}, {company.country}
            </p>
            <p>
              <strong>Sumber Customer:</strong>{' '}
              <span className={`font-bold ${t.primary}`}>
                {company.customerSource || inferCustomerSourceFromLeadSource(company.leadSource)}
              </span>
              {company.campaignName ? ` · Kampanye: ${company.campaignName}` : ''}
            </p>
            {(company.firstTouchAttribution || company.lastTouchAttribution) && (
              <p className={`text-[11px] ${t.textSec}`}>
                <strong>Atribusi:</strong> First: {company.firstTouchAttribution || '-'} · Last:{' '}
                {company.lastTouchAttribution || '-'}
              </p>
            )}
            {company.utmParams && (company.utmParams.utm_source || company.utmParams.utm_campaign) && (
              <p className={`text-[10.5px] font-mono ${t.textSec}`}>
                UTM: {company.utmParams.utm_source || '-'} / {company.utmParams.utm_medium || '-'} /{' '}
                {company.utmParams.utm_campaign || '-'}
              </p>
            )}
            <p>
              <strong>Telepon / Email:</strong> {company.companyPhone} • {company.companyEmail}
            </p>
            <p>
              <strong>Nilai Estimasi Kontrak:</strong>{' '}
              {discounted ? (
                <span>
                  <span className={`font-mono line-through mr-1.5 ${t.textSec}`}>
                    {formatIdr(company.estimatedValueIdr)}
                  </span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    Net {formatIdr(netValue)}
                  </span>
                </span>
              ) : (
                <span className={`font-mono font-bold ${t.primary}`}>
                  {formatIdr(company.estimatedValueIdr)}
                </span>
              )}
            </p>
            {discounted && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                Diskon Aktif: {company.discountCode || 'MANUAL'} (
                {company.discountPercent ? `${company.discountPercent}%` : ''}
                {company.discountFixedIdr ? ` + ${formatIdr(company.discountFixedIdr)}` : ''})
                {company.discountNote ? ` — ${company.discountNote}` : ''}
              </p>
            )}
            {company.isCustomer && (
              <div className="pt-1.5 mt-1.5 border-t border-black/10 dark:border-white/10 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px]">
                    <strong>Tanggal Persetujuan Klien:</strong>{' '}
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {company.approvedAt || company.convertedAt || '-'}
                    </span>
                    {company.convertedBy ? ` • oleh ${company.convertedBy}` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => setEditingApproveDate((v) => !v)}
                    className={`text-[10px] font-bold ${t.primary}`}
                  >
                    {editingApproveDate ? 'Tutup' : 'Ubah Tgl'}
                  </button>
                </div>
                {editingApproveDate && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="date"
                      value={customApproveDateText}
                      onChange={(e) => setCustomApproveDateText(e.target.value)}
                      className={`flex-1 px-2 py-1 rounded-lg border ${t.border} ${t.inputBg} text-[11px] font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!customApproveDateText) return;
                        const ts = Date.parse(`${customApproveDateText}T10:00:00+07:00`);
                        onUpdateCompany({
                          approvedAt: formatIsoDateDisplay(customApproveDateText),
                          approvedAtMs: Number.isFinite(ts) ? ts : Date.now(),
                        });
                        setEditingApproveDate(false);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] text-[10px] font-bold"
                    >
                      Simpan
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sumber Customer Audit & Admin Correction */}
          <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-xs">Pelacakan &amp; Riwayat Sumber Customer</p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowSourceOverride((v) => !v)}
                  className={`text-[10.5px] font-bold ${t.primary}`}
                >
                  {showSourceOverride ? 'Tutup Koreksi' : 'Koreksi Sumber (Admin)'}
                </button>
              )}
            </div>
            {isAdmin && showSourceOverride && (
              <div className={`p-2.5 rounded-xl border ${t.border} ${t.surface} space-y-2`}>
                <select
                  value={editSourceVal}
                  onChange={(e) => setEditSourceVal(e.target.value as CustomerSource)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                >
                  {CUSTOMER_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={editFirstTouch}
                    onChange={(e) => setEditFirstTouch(e.target.value)}
                    placeholder="First touch"
                    className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                  />
                  <input
                    value={editLastTouch}
                    onChange={(e) => setEditLastTouch(e.target.value)}
                    placeholder="Last touch"
                    className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                  />
                </div>
                <input
                  value={editCampaign}
                  onChange={(e) => setEditCampaign(e.target.value)}
                  placeholder="Nama kampanye"
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <input
                  value={editSourceReason}
                  onChange={(e) => setEditSourceReason(e.target.value)}
                  placeholder="Alasan koreksi sumber (audit log)"
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <button
                  type="button"
                  disabled={sourceSaving}
                  onClick={async () => {
                    setSourceSaving(true);
                    try {
                      const res = await apiClient.updateCompanySource(company.id, {
                        customerSource: editSourceVal,
                        firstTouchAttribution: editFirstTouch,
                        lastTouchAttribution: editLastTouch,
                        campaignName: editCampaign,
                        reason: editSourceReason || 'Koreksi input sumber oleh Admin',
                      });
                      onDbUpdated?.(res.db);
                      setShowSourceOverride(false);
                      setEditSourceReason('');
                      onShowToast(`Sumber ${company.ptName} diperbarui ke ${editSourceVal}.`);
                    } catch (err) {
                      onShowToast(
                        err instanceof Error ? err.message : 'Gagal memperbarui sumber customer.'
                      );
                    } finally {
                      setSourceSaving(false);
                    }
                  }}
                  className="w-full py-1.5 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] font-bold disabled:opacity-50"
                >
                  {sourceSaving ? 'Menyimpan...' : 'Simpan Koreksi Sumber'}
                </button>
              </div>
            )}
            {(company.sourceHistory || []).length === 0 ? (
              <p className={`text-[10.5px] ${t.textSec}`}>
                Belum ada riwayat perubahan sumber customer.
              </p>
            ) : (
              <div className="space-y-1">
                {(company.sourceHistory || []).slice(0, 4).map((h) => (
                  <p key={h.id} className={`text-[10px] ${t.textSec}`}>
                    {h.editedAt} · {h.previousSource} → <strong>{h.nextSource}</strong> ({h.reason} ·{' '}
                    {h.editedBy})
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Pembuatan Penawaran & Kalkulator Diskon Loyalitas B2B */}
          <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold flex items-center gap-1.5">
                <BadgePercent className={`w-4 h-4 ${t.primary}`} />
                Penawaran &amp; Kalkulasi Diskon B2B ({company.isCustomer ? `${tierInfo.tier} ${tierInfo.discountPercent}%` : 'Non-B2B 0%'})
              </p>
              <div className="flex items-center gap-1.5">
                {discounted && company.isCustomer && (
                  <button
                    type="button"
                    onClick={onClearDiscount}
                    className="px-2 py-1 rounded-lg border border-red-500/40 text-[10px] font-bold text-red-700 dark:text-red-400"
                  >
                    Hapus
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowDiscountForm((v) => !v)}
                  className="px-3 py-1 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] text-[11px] font-extrabold shadow-sm"
                >
                  {showDiscountForm ? 'Tutup' : 'Buat Penawaran'}
                </button>
              </div>
            </div>

            {showDiscountForm && (
              <div className={`p-2.5 rounded-xl border ${t.border} ${t.surface} space-y-2`}>
                {!company.isCustomer && (
                  <div className="p-2 rounded-lg border border-amber-600/35 bg-amber-500/10 text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">
                    Perusahaan ini belum berstatus Customer B2B resmi (saat ini: {company.prospectStatus}). Diskon B2B hanya berlaku untuk customer B2B resmi.
                  </div>
                )}

                <div className="space-y-1">
                  <label className={`text-[10px] font-semibold ${t.textSec}`}>
                    Harga Produk / Nilai Penawaran Dasar (IDR)
                  </label>
                  <input
                    value={baseValueText}
                    onChange={(e) => setBaseValueText(e.target.value.replace(/\D/g, ''))}
                    placeholder="Harga Produk (IDR)"
                    className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                  />
                </div>

                {selectedBaseProd && (
                  <div className={`p-2 rounded-lg border ${t.border} ${t.surfaceVar} space-y-1.5`}>
                    <p className={`text-[10px] font-semibold ${t.textSec}`}>
                      Atau ambil dari Katalog Layanan Furniture:
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      <select
                        value={prodIdForBase}
                        onChange={(e) => setProdIdForBase(Number(e.target.value))}
                        className={`col-span-2 px-2 py-1 rounded-lg border ${t.border} ${t.inputBg} text-[10px]`}
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatIdr(getEffectivePrice(p))})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={prodQtyForBase}
                        onChange={(e) =>
                          setProdQtyForBase(Math.max(1, Number(e.target.value) || 1))
                        }
                        className={`px-2 py-1 rounded-lg border ${t.border} ${t.inputBg} text-[10px] font-mono`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const total =
                          Math.max(1, prodQtyForBase) * getEffectivePrice(selectedBaseProd);
                        setBaseValueText(String(total));
                      }}
                      className="w-full py-1 rounded-lg bg-[#2B2620] text-[#FAF8F4] text-[10px] font-bold"
                    >
                      Pakai Harga Produk ({formatIdr(Math.max(1, prodQtyForBase) * getEffectivePrice(selectedBaseProd))})
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-0.5">
                    <label className={`text-[10px] ${t.textSec}`}>Diskon Tier Tertinggi (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={tierInfo.discountPercent}
                      value={company.isCustomer ? discPct : 0}
                      disabled={!company.isCustomer}
                      onChange={(e) =>
                        setDiscPct(
                          Math.max(0, Math.min(tierInfo.discountPercent, Number(e.target.value) || 0))
                        )
                      }
                      className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono disabled:opacity-50`}
                    />
                  </div>
                  <div className="space-y-0.5">
                    <label className={`text-[10px] ${t.textSec}`}>Kode Penawaran</label>
                    <input
                      value={discCode}
                      onChange={(e) => setDiscCode(e.target.value.toUpperCase())}
                      className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                    />
                  </div>
                </div>
                <input
                  value={discNote}
                  onChange={(e) => setDiscNote(e.target.value)}
                  placeholder="Catatan penawaran"
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <div className={`p-2 rounded-lg border ${t.border} ${t.surfaceVar} space-y-0.5 text-[11px]`}>
                  <div className="flex justify-between">
                    <span className={t.textSec}>Harga Produk</span>
                    <span className="font-mono">{formatIdr(quotationPricing.grossAmountIdr)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 dark:text-amber-400">
                    <span>Diskon ({quotationPricing.discountPercent}%)</span>
                    <span className="font-mono">- {formatIdr(quotationPricing.discountAmountIdr)}</span>
                  </div>
                  <div className="flex justify-between font-extrabold text-emerald-700 dark:text-emerald-400">
                    <span>Total Pembayaran</span>
                    <span className="font-mono">{formatIdr(quotationPricing.netAmountIdr)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!company.isCustomer}
                  onClick={() => {
                    if (!company.isCustomer) return;
                    if (baseValueNum !== company.estimatedValueIdr) {
                      onUpdateCompany({ estimatedValueIdr: baseValueNum });
                    }
                    onApplyDiscount({
                      discountPercent: quotationPricing.discountPercent,
                      discountFixedIdr: 0,
                      discountCode: discCode.trim() || `B2B-${tierInfo.tier.toUpperCase()}`,
                      discountNote: discNote.trim() || `Diskon loyalitas ${tierInfo.tier} (${quotationPricing.discountPercent}%)`,
                      discountedValueIdr: quotationPricing.netAmountIdr,
                    });
                    setShowDiscountForm(false);
                  }}
                  className="w-full py-2 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] font-extrabold shadow-sm disabled:opacity-45"
                >
                  Terapkan Diskon Penawaran B2B
                </button>
              </div>
            )}
          </div>

          {!company.isCustomer && (
            <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2.5`}>
              <p className="font-bold">Status Pipeline Jual Beli Furniture:</p>
              <div className="flex flex-wrap gap-1.5">
                {B2B_PROSPECT_STATUSES.map((st) => (
                  <button
                    key={st}
                    onClick={() => onUpdateStatus(st)}
                    className={`px-2 py-1 rounded-full text-[10px] font-semibold border ${
                      company.prospectStatus === st
                        ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                        : `${t.border} ${t.surface}`
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-black/10 dark:border-white/10 space-y-1.5">
                <label className={`text-[10px] font-bold flex items-center gap-1 ${t.primary}`}>
                  <Calendar className="w-3.5 h-3.5" />
                  Tanggal Persetujuan Menjadi Customer B2B Resmi *
                </label>
                <input
                  type="date"
                  value={approveDate}
                  onChange={(e) => setApproveDate(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                />
                <button
                  onClick={() => onConvertToCustomer(approveDate || new Date().toISOString().slice(0, 10))}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-md"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve — Jadikan Customer B2B Resmi
                </button>
              </div>
            </div>
          )}

          {/* Checkout & Riwayat Pembelian Perusahaan B2B */}
          <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold flex items-center gap-1.5">
                <ShoppingBag className={`w-4 h-4 ${t.primary}`} />
                Checkout &amp; Riwayat Pembelian B2B
              </p>
              {company.isCustomer && (
                <button
                  type="button"
                  onClick={() => setShowOrderForm((v) => !v)}
                  className="px-3 py-1 rounded-lg bg-[#2B2620] text-[#FAF8F4] text-[11px] font-extrabold shadow-sm"
                >
                  {showOrderForm ? 'Tutup Form' : '+ Checkout Transaksi'}
                </button>
              )}
            </div>

            {!company.isCustomer ? (
              <div className="p-2.5 rounded-lg border border-amber-600/35 bg-amber-500/10 flex items-start gap-2 text-[11px]">
                <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className={t.textSec}>
                  Belum Menjadi Customer B2B Resmi (status: {company.prospectStatus}). Pembelian dan diskon B2B hanya tersedia setelah disetujui (Approve).
                </p>
              </div>
            ) : (
              <>
                {showOrderForm && (
                  <div className={`p-2.5 rounded-xl border ${t.border} ${t.surface} space-y-2`}>
                    <p className={`text-[10px] font-bold uppercase tracking-wider ${t.primary}`}>
                      Checkout Transaksi B2B ({company.ptName} · Tier {tierInfo.tier} {tierInfo.discountPercent}%)
                    </p>
                    {selectedOrdProd && (
                      <div className="grid grid-cols-3 gap-1.5">
                        <select
                          value={ordProdId}
                          onChange={(e) => {
                            const nextId = Number(e.target.value);
                            setOrdProdId(nextId);
                            const found = products.find((p) => p.id === nextId);
                            if (found) {
                              setOrdGrossText(String(Math.max(20, ordQty) * getEffectivePrice(found)));
                            }
                          }}
                          className={`col-span-2 px-2 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[11px]`}
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({formatIdr(getEffectivePrice(p))})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={20}
                          max={5000}
                          value={ordQty}
                          onChange={(e) => {
                            const nextQty = Math.max(20, Number(e.target.value) || 20);
                            setOrdQty(nextQty);
                            if (selectedOrdProd) {
                              setOrdGrossText(String(nextQty * getEffectivePrice(selectedOrdProd)));
                            }
                          }}
                          placeholder="Min. 20"
                          className={`px-2 py-1.5 rounded-lg border ${t.border} ${t.inputBg} text-[11px] font-mono`}
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5">
                        <span className={`text-[10px] ${t.textSec}`}>Harga Produk (IDR)</span>
                        <input
                          value={ordGrossText}
                          onChange={(e) => setOrdGrossText(e.target.value.replace(/\D/g, ''))}
                          className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className={`text-[10px] ${t.textSec}`}>Tanggal Transaksi</span>
                        <input
                          type="date"
                          value={ordDate}
                          onChange={(e) => setOrdDate(e.target.value)}
                          className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                        />
                      </label>
                    </div>

                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg border border-black/10 dark:border-white/10 cursor-pointer text-[11px]">
                      <span>
                        Terapkan Diskon Loyalitas Tertinggi (Tier <strong>{getLoyaltyTierDisplayLabel(tierInfo.tier)}</strong>: <strong>{tierInfo.discountPercent}%</strong> · 1x per transaksi)
                      </span>
                      <input
                        type="checkbox"
                        checked={ordApplyLoyaltyDiscount && tierInfo.discountPercent > 0}
                        disabled={tierInfo.discountPercent <= 0}
                        onChange={(e) => setOrdApplyLoyaltyDiscount(e.target.checked)}
                        className="accent-[#9A6B3F]"
                      />
                    </label>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                      {(['Lunas', 'Termin', 'Menunggu Pembayaran', 'Dibatalkan'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setOrdPayStatus(st)}
                          className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border ${
                            ordPayStatus === st
                              ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                              : `${t.border} ${t.surfaceVar}`
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    <p className={`text-[10px] ${t.textSec}`}>
                      {ordPayStatus === 'Dibatalkan' || ordPayStatus === 'Menunggu Pembayaran'
                        ? 'Catatan: Transaksi berstatus Dibatalkan / Menunggu Pembayaran tidak dihitung ke kenaikan tier loyalitas.'
                        : 'Transaksi dibayar & selesai akan langsung dihitung ke kenaikan tier loyalitas perusahaan.'}
                    </p>

                    <input
                      value={ordNotes}
                      onChange={(e) => setOrdNotes(e.target.value)}
                      placeholder="Catatan transaksi / SPK furniture (opsional)"
                      className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                    />

                    <div className={`p-2 rounded-lg border ${t.border} ${t.surfaceVar} space-y-0.5 text-[11px]`}>
                      <div className="flex justify-between">
                        <span className={t.textSec}>Harga Produk</span>
                        <span className="font-mono">{formatIdr(ordPricing.grossAmountIdr)}</span>
                      </div>
                      <div className="flex justify-between text-amber-700 dark:text-amber-400">
                        <span>Diskon ({ordPricing.discountPercent}%)</span>
                        <span className="font-mono">- {formatIdr(ordPricing.discountAmountIdr)}</span>
                      </div>
                      <div className="flex justify-between font-extrabold text-emerald-700 dark:text-emerald-400">
                        <span>Total Pembayaran</span>
                        <span className="font-mono">{formatIdr(ordPricing.netAmountIdr)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedOrdProd || ordPricing.grossAmountIdr <= 0) return;
                        onAddOrder({
                          orderDate: ordDate || new Date().toISOString().slice(0, 10),
                          productId: selectedOrdProd.id,
                          productName: selectedOrdProd.name,
                          qty: Math.max(20, ordQty),
                          grossAmountIdr: ordPricing.grossAmountIdr,
                          discountPercent: ordPricing.discountPercent,
                          discountFixedIdr: ordPricing.discountAmountIdr,
                          netAmountIdr: ordPricing.netAmountIdr,
                          loyaltyTierAtOrder: tierInfo.tier,
                          loyaltyDiscountApplied: ordPricing.loyaltyDiscountApplied,
                          paymentStatus: ordPayStatus,
                          notes: ordNotes.trim(),
                          createdBy: currentStaffId,
                        });
                        setOrdNotes('');
                        setShowOrderForm(false);
                      }}
                      className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold"
                    >
                      Simpan Transaksi B2B
                    </button>
                  </div>
                )}

                {isAdmin ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={t.textSec}>
                        Pembelian Sah: <strong className={t.primary}>{completedPaidCount}x</strong>
                        {excludedCount > 0 ? ` (${excludedCount} tidak dihitung)` : ''}
                      </span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        Total Net:{' '}
                        {formatIdr(
                          companyOrders
                            .filter((o) => isCompletedPaidOrder(o))
                            .reduce((s, o) => s + o.netAmountIdr, 0)
                        )}
                      </span>
                    </div>
                    {companyOrders.length === 0 ? (
                      <p className={`text-[11px] ${t.textSec}`}>
                        Belum ada riwayat pembelian tercatat untuk perusahaan ini.
                      </p>
                    ) : (
                      companyOrders.map((ord) => {
                        const counted = isCompletedPaidOrder(ord);
                        const isEditing = editingOrderId === ord.id && editOrdDraft !== null;
                        return (
                          <div
                            key={ord.id}
                            className={`p-2 rounded-lg border ${t.border} ${t.surface} text-[11px] space-y-1`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`font-mono font-bold ${t.primary}`}>
                                {ord.orderNumber}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`text-[10px] font-bold ${
                                    counted
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {ord.paymentStatus} · {counted ? 'Dihitung' : 'Tidak Dihitung'}
                                </span>
                                {onUpdateB2bOrder && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isEditing) {
                                        setEditingOrderId(null);
                                        setEditOrdDraft(null);
                                      } else {
                                        setEditingOrderId(ord.id);
                                        setEditOrdDraft({
                                          productName: ord.productName,
                                          qty: Math.max(20, ord.qty),
                                          grossAmountIdr: ord.grossAmountIdr,
                                          discountPercent: ord.discountPercent,
                                          paymentStatus: ord.paymentStatus,
                                          orderDate: ord.orderDate,
                                          createdBy: ord.createdBy,
                                          notes: ord.notes || '',
                                        });
                                      }
                                    }}
                                    className={`px-1.5 py-0.5 rounded border ${t.border} text-[9.5px] font-bold ${t.primary}`}
                                  >
                                    {isEditing ? 'Batal' : 'Edit'}
                                  </button>
                                )}
                                {onDeleteB2bOrder && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteB2bOrder(company.id, ord.id)}
                                    className="px-1.5 py-0.5 rounded border border-red-500/35 text-[9.5px] font-bold text-red-600 dark:text-red-400"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </div>
                            {isEditing && editOrdDraft ? (
                              <div className={`p-2 rounded-lg border ${t.border} ${t.surfaceVar} space-y-1.5`}>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  <input
                                    value={editOrdDraft.productName}
                                    onChange={(e) =>
                                      setEditOrdDraft({ ...editOrdDraft, productName: e.target.value })
                                    }
                                    placeholder="Nama Produk"
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px]`}
                                  />
                                  <input
                                    type="number"
                                    min={20}
                                    value={editOrdDraft.qty}
                                    onChange={(e) =>
                                      setEditOrdDraft({
                                        ...editOrdDraft,
                                        qty: Math.max(20, Number(e.target.value) || 20),
                                      })
                                    }
                                    placeholder="Qty (Min. 20)"
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px] font-mono`}
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={editOrdDraft.grossAmountIdr}
                                    onChange={(e) =>
                                      setEditOrdDraft({
                                        ...editOrdDraft,
                                        grossAmountIdr: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    placeholder="Harga Bruto IDR"
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px] font-mono`}
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={80}
                                    value={editOrdDraft.discountPercent}
                                    onChange={(e) =>
                                      setEditOrdDraft({
                                        ...editOrdDraft,
                                        discountPercent: Math.min(80, Math.max(0, Number(e.target.value) || 0)),
                                      })
                                    }
                                    placeholder="Diskon (%)"
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px] font-mono`}
                                  />
                                  <select
                                    value={editOrdDraft.paymentStatus}
                                    onChange={(e) =>
                                      setEditOrdDraft({
                                        ...editOrdDraft,
                                        paymentStatus: e.target.value as B2bCompanyOrder['paymentStatus'],
                                      })
                                    }
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px]`}
                                  >
                                    {(['Lunas', 'Termin', 'Termin B2B', 'Menunggu Pembayaran', 'Dibatalkan'] as const).map(
                                      (st) => (
                                        <option key={st} value={st}>
                                          {st}
                                        </option>
                                      )
                                    )}
                                  </select>
                                  <input
                                    type="date"
                                    value={editOrdDraft.orderDate}
                                    onChange={(e) =>
                                      setEditOrdDraft({ ...editOrdDraft, orderDate: e.target.value })
                                    }
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px] font-mono`}
                                  />
                                  <input
                                    value={editOrdDraft.createdBy}
                                    onChange={(e) =>
                                      setEditOrdDraft({ ...editOrdDraft, createdBy: e.target.value })
                                    }
                                    placeholder="PIC Tim"
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px] font-mono`}
                                  />
                                  <input
                                    value={editOrdDraft.notes}
                                    onChange={(e) =>
                                      setEditOrdDraft({ ...editOrdDraft, notes: e.target.value })
                                    }
                                    placeholder="Catatan"
                                    className={`px-2 py-1 rounded border ${t.border} ${t.inputBg} text-[10.5px]`}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateB2bOrder?.(company.id, ord.id, editOrdDraft);
                                    setEditingOrderId(null);
                                    setEditOrdDraft(null);
                                  }}
                                  className="w-full py-1.5 rounded bg-emerald-600 text-white text-[10.5px] font-extrabold"
                                >
                                  Simpan Perubahan Pembelian
                                </button>
                              </div>
                            ) : (
                              <>
                                <p className="font-semibold">
                                  {ord.qty}x {ord.productName}
                                </p>
                                <div className={`grid grid-cols-3 gap-1 text-[10px] font-mono ${t.textSec}`}>
                                  <span>Harga: {formatIdr(ord.grossAmountIdr)}</span>
                                  <span>Diskon ({ord.discountPercent}%): -{formatIdr(ord.discountFixedIdr)}</span>
                                  <span className="text-right font-bold text-emerald-700 dark:text-emerald-400">
                                    Bayar: {formatIdr(ord.netAmountIdr)}
                                  </span>
                                </div>
                                <p className={`text-[9.5px] ${t.textSec}`}>
                                  {formatIsoDateDisplay(ord.orderDate)} • oleh {ord.createdBy}
                                  {ord.notes ? ` • ${ord.notes}` : ''}
                                </p>
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <div className={`p-2 rounded-lg border ${t.border} ${t.surface} flex items-start gap-2 text-[10.5px]`}>
                    <Lock className="w-3.5 h-3.5 text-[#9A6B3F] dark:text-[#C59B6D] shrink-0 mt-0.5" />
                    <p className={t.textSec}>
                      Anda dapat mencatat transaksi checkout ke Customer B2B Resmi ini. Riwayat lengkap pembelian &amp; total nilai transaksi perusahaan hanya dapat dilihat oleh{' '}
                      <strong>Admin (@admin)</strong>.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Kontak Section */}
          <div className="pt-2 border-t border-black/10 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-bold">Daftar Kontak ({company.pics.length})</p>
              <button
                onClick={() => setShowPicForm((v) => !v)}
                className={`text-[11px] font-bold ${t.primary}`}
              >
                + Tambah Kontak
              </button>
            </div>

            {showPicForm && (
              <div className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2`}>
                <input
                  value={picName}
                  onChange={(e) => setPicName(e.target.value)}
                  placeholder="Nama Lengkap Kontak *"
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={picTitle}
                    onChange={(e) => setPicTitle(e.target.value)}
                    placeholder="Jabatan"
                    className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                  />
                  <input
                    value={picPhone}
                    onChange={(e) => setPicPhone(e.target.value)}
                    placeholder="No. WhatsApp *"
                    className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                  />
                </div>
                <input
                  value={picEmail}
                  onChange={(e) => setPicEmail(e.target.value)}
                  placeholder="Email Kontak"
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <button
                  onClick={() => {
                    if (!picName.trim() || !picPhone.trim()) return;
                    onAddPic({
                      fullName: picName.trim(),
                      jobTitle: picTitle.trim(),
                      department: '',
                      whatsappPhone: picPhone.trim(),
                      email: picEmail.trim(),
                      relationshipNotes: '',
                      isPrimary: false,
                    });
                    setPicName('');
                    setPicTitle('');
                    setPicPhone('');
                    setPicEmail('');
                    setShowPicForm(false);
                  }}
                  className="w-full py-1.5 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] font-bold"
                >
                  Simpan Kontak
                </button>
              </div>
            )}

            {company.pics.map((pic) => (
              <div
                key={pic.id}
                className={`p-2.5 rounded-xl border ${t.border} flex items-center justify-between`}
              >
                <div>
                  <p className="font-bold">
                    {pic.fullName} {pic.jobTitle ? `(${pic.jobTitle})` : ''}
                  </p>
                  <p className={`text-[10px] ${t.textSec}`}>
                    {pic.whatsappPhone} {pic.email ? `• ${pic.email}` : ''}
                  </p>
                </div>
                {company.pics.length > 1 && (
                  <button onClick={() => onDeletePic(pic.id)} className="text-red-600 dark:text-red-400 p-1">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Activities & Follow-ups */}
          <div className="pt-2 border-t border-black/10 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-bold">Aktivitas & Follow-up ({company.activities.length})</p>
              <button
                onClick={() => setShowActForm((v) => !v)}
                className={`text-[11px] font-bold ${t.primary}`}
              >
                + Tambah Aktivitas
              </button>
            </div>

            {showActForm && (
              <div className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2`}>
                <div className="flex gap-1.5">
                  {['WhatsApp', 'Meeting', 'Telepon', 'Email'].map((ch) => (
                    <button
                      key={ch}
                      onClick={() => setActChannel(ch)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                        actChannel === ch
                          ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                          : `${t.border} ${t.inputBg}`
                      }`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
                <input
                  value={actSummary}
                  onChange={(e) => setActSummary(e.target.value)}
                  placeholder="Ringkasan follow-up / komunikasi *"
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <input
                  type="date"
                  value={actDate}
                  onChange={(e) => setActDate(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                />
                <button
                  onClick={() => {
                    if (!actSummary.trim()) return;
                    onAddActivity({
                      activityType: 'Follow-up',
                      channel: actChannel,
                      summary: actSummary.trim(),
                      detail: '',
                      nextFollowUpDate: actDate,
                      isFollowUpDone: false,
                      createdBy: currentStaffId,
                    });
                    setActSummary('');
                    setShowActForm(false);
                  }}
                  className="w-full py-1.5 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] font-bold"
                >
                  Simpan Follow-up
                </button>
              </div>
            )}

            {company.activities.map((act) => (
              <div key={act.id} className={`p-2 rounded-xl border ${t.border} flex items-start gap-2`}>
                <input
                  type="checkbox"
                  checked={act.isFollowUpDone}
                  onChange={(e) => onToggleFollowUp(act.id, e.target.checked)}
                  className="mt-0.5 accent-[#9A6B3F]"
                />
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold ${act.isFollowUpDone ? 'line-through opacity-60' : ''}`}>
                    [{act.channel}] {act.summary}
                  </p>
                  <p className={`text-[10px] ${t.textSec}`}>
                    {act.nextFollowUpDate ? `Target: ${act.nextFollowUpDate} • ` : ''}
                    {act.createdAt}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className={`p-3 border-t ${t.border} flex gap-2 shrink-0`}>
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 py-2 rounded-xl border ${t.border} text-xs font-semibold flex items-center justify-center gap-1.5`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="flex-1 py-2 rounded-xl bg-[#9A6B3F] text-[#FAF8F4] text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Perusahaan
          </button>
        </div>
      </div>
    </div>
  );
}

function EditableClientsAndOrdersPanel({
  t,
  companies,
  storeOrders,
  internalStaffUsers,
  loyaltyConfig,
  onUpdateCompany,
  onUpdateB2bOrder,
  onDeleteB2bOrder,
  onUpdateStoreOrder,
  onShowToast,
}: {
  t: ThemeTokens;
  companies: B2bCompany[];
  storeOrders: StoreOrder[];
  internalStaffUsers: InternalStaffUserOption[];
  loyaltyConfig?: LoyaltyConfig;
  onUpdateCompany: (id: number, updated: Partial<B2bCompany>) => void;
  onUpdateB2bOrder?: (
    companyId: number,
    orderId: number,
    patch: Partial<B2bCompanyOrder>
  ) => void;
  onDeleteB2bOrder?: (companyId: number, orderId: number) => void;
  onUpdateStoreOrder?: (orderNumber: string, patch: Partial<StoreOrder>) => Promise<void>;
  onShowToast: (msg: string) => void;
}) {
  const [tableTab, setTableTab] = useState<'clients' | 'orders'>('clients');
  const [filterText, setFilterText] = useState('');
  const [expanded, setExpanded] = useState(true);

  const tierRules = loyaltyConfig?.tierRules || DEFAULT_LOYALTY_CONFIG.tierRules;
  const getTierDiscount = (tier: LoyaltyTier) => {
    const found = tierRules.find((r) => normalizeLoyaltyTier(r.tier) === tier);
    if (found) return found.discountPercent;
    return tier === 'Gold' ? 15 : tier === 'Silver' ? 7 : tier === 'Copper' ? 3 : 0;
  };

  // Inline client row edits keyed by company.id
  const [clientEdits, setClientEdits] = useState<
    Record<
      number,
      {
        ptName: string;
        brandName: string;
        industry: string;
        city: string;
        companyPhone: string;
        companyEmail: string;
        picName: string;
        picPhone: string;
        customerSource: CustomerSource;
        assignedStaff: string;
        prospectStatus: B2bProspectStatus;
        isCustomer: boolean;
        loyaltyTier: LoyaltyTier;
        estimatedValueIdr: number;
        cooperationNotes: string;
      }
    >
  >({});

  // Inline B2B order row edits keyed by `${companyId}-${orderId}`
  const [b2bOrderEdits, setB2bOrderEdits] = useState<
    Record<
      string,
      {
        productName: string;
        qty: number;
        grossAmountIdr: number;
        discountPercent: number;
        paymentStatus: B2bCompanyOrder['paymentStatus'];
        orderDate: string;
        createdBy: string;
        notes: string;
      }
    >
  >({});

  // Inline Storefront Portal order row edits keyed by orderNumber
  const [storeOrderEdits, setStoreOrderEdits] = useState<
    Record<
      string,
      {
        companyName: string;
        customerName: string;
        customerEmail: string;
        customerPhone: string;
        city: string;
        firstItemQty: number;
        paymentMethod: string;
        paymentStatus: StoreOrder['paymentStatus'];
        orderStatus: string;
        discountCode: string;
        discountAmount: number;
        shippingFee: number;
        notes: string;
      }
    >
  >({});
  const [savingStoreOrderNo, setSavingStoreOrderNo] = useState<string | null>(null);

  const q = filterText.trim().toLowerCase();

  const visibleCompanies = useMemo(
    () =>
      companies.filter(
        (c) =>
          !q ||
          c.ptName.toLowerCase().includes(q) ||
          c.brandName.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          (c.companyEmail || '').toLowerCase().includes(q)
      ),
    [companies, q]
  );

  const flatB2bOrders = useMemo(
    () =>
      companies.flatMap((c) =>
        (c.orders || [])
          .filter(
            (o) =>
              !q ||
              c.ptName.toLowerCase().includes(q) ||
              o.orderNumber.toLowerCase().includes(q) ||
              o.productName.toLowerCase().includes(q) ||
              c.city.toLowerCase().includes(q)
          )
          .map((o) => ({ company: c, order: o }))
      ),
    [companies, q]
  );

  const visibleStoreOrders = useMemo(
    () =>
      storeOrders.filter(
        (o) =>
          !q ||
          o.orderNumber.toLowerCase().includes(q) ||
          (o.companyName || '').toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q) ||
          o.city.toLowerCase().includes(q)
      ),
    [storeOrders, q]
  );

  return (
    <div className={`p-3.5 rounded-2xl border ${t.border} ${t.surface} space-y-3 mt-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs sm:text-sm font-extrabold flex items-center gap-1.5">
            <Table2 className={`w-4 h-4 ${t.primary}`} />
            Database Master Editable Semua Kolom (Klien &amp; Pembelian)
          </h3>
          <p className={`text-[10.5px] ${t.textSec}`}>
            Data dummy dan transaksi riil tersedia &amp; dapat langsung diubah pada setiap kolomnya.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setTableTab('clients');
              setExpanded(true);
            }}
            className={`px-3 py-1 rounded-xl text-[11px] font-bold border ${
              tableTab === 'clients' && expanded
                ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                : `${t.border} ${t.surfaceVar}`
            }`}
          >
            Data Klien ({companies.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTableTab('orders');
              setExpanded(true);
            }}
            className={`px-3 py-1 rounded-xl text-[11px] font-bold border ${
              tableTab === 'orders' && expanded
                ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                : `${t.border} ${t.surfaceVar}`
            }`}
          >
            Data Pembelian ({flatB2bOrders.length + storeOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border ${t.border} ${t.surfaceVar}`}
          >
            {expanded ? 'Lipat' : 'Buka Tabel'}
          </button>
        </div>
      </div>

      {expanded && (
        <>
          <div className="relative max-w-sm">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${t.textSec}`} />
            <input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter nama PT, produk, no order, wilayah, email..."
              className={`w-full pl-8 pr-3 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
            />
          </div>

          {tableTab === 'clients' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px] min-w-[1280px]">
                <thead>
                  <tr className={`border-b ${t.border} text-[10px] ${t.textSec}`}>
                    <th className="py-2 pr-2 font-bold">Nama PT / Perusahaan</th>
                    <th className="py-2 px-1.5 font-bold">Brand</th>
                    <th className="py-2 px-1.5 font-bold">Industri</th>
                    <th className="py-2 px-1.5 font-bold">Wilayah</th>
                    <th className="py-2 px-1.5 font-bold">Email &amp; Telepon</th>
                    <th className="py-2 px-1.5 font-bold">PIC Klien &amp; WA</th>
                    <th className="py-2 px-1.5 font-bold">Sumber</th>
                    <th className="py-2 px-1.5 font-bold">PIC Tim</th>
                    <th className="py-2 px-1.5 font-bold">Status &amp; Resmi</th>
                    <th className="py-2 px-1.5 font-bold">Tier Diskon</th>
                    <th className="py-2 px-1.5 font-bold">Nilai Bruto (IDR)</th>
                    <th className="py-2 px-1.5 font-bold">Catatan</th>
                    <th className="py-2 pl-2 font-bold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5">
                  {visibleCompanies.map((c) => {
                    const row = clientEdits[c.id] || {
                      ptName: c.ptName,
                      brandName: c.brandName || '',
                      industry: c.industry || 'Furniture & Pengembang Residensial',
                      city: normalizeJakartaCity(c.city) || 'Jakarta Selatan',
                      companyPhone: c.companyPhone || '',
                      companyEmail: c.companyEmail || '',
                      picName: c.pics[0]?.fullName || '',
                      picPhone: c.pics[0]?.whatsappPhone || '',
                      customerSource:
                        c.customerSource || inferCustomerSourceFromLeadSource(c.leadSource),
                      assignedStaff: c.assignedStaff,
                      prospectStatus: normalizeB2bProspectStatus(c.prospectStatus),
                      isCustomer: c.isCustomer,
                      loyaltyTier: normalizeLoyaltyTier(c.loyaltyTier || 'Reguler'),
                      estimatedValueIdr: c.estimatedValueIdr || 0,
                      cooperationNotes: c.cooperationNotes || '',
                    };
                    const setField = (patch: Partial<typeof row>) =>
                      setClientEdits((prev) => ({
                        ...prev,
                        [c.id]: { ...row, ...patch },
                      }));
                    const isDirty = Boolean(clientEdits[c.id]);
                    const tierPct = getTierDiscount(row.loyaltyTier);
                    return (
                      <tr key={c.id} className="align-top hover:bg-black/[0.015] dark:hover:bg-white/[0.015]">
                        <td className="py-1.5 pr-1.5">
                          <input
                            value={row.ptName}
                            onChange={(e) => setField({ ptName: e.target.value })}
                            className={`w-44 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-semibold`}
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            value={row.brandName}
                            onChange={(e) => setField({ brandName: e.target.value })}
                            className={`w-28 px-2 py-1 rounded border ${t.border} ${t.inputBg}`}
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            value={row.industry}
                            onChange={(e) => setField({ industry: e.target.value })}
                            className={`w-36 px-2 py-1 rounded border ${t.border} ${t.inputBg}`}
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <select
                            value={row.city}
                            onChange={(e) => setField({ city: e.target.value })}
                            className={`w-36 px-1.5 py-1 rounded border ${t.border} ${t.inputBg}`}
                          >
                            {JAKARTA_AREAS.map((area) => (
                              <option key={area} value={area}>
                                {area}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1 space-y-1">
                          <input
                            value={row.companyEmail}
                            onChange={(e) => setField({ companyEmail: e.target.value })}
                            placeholder="Email"
                            className={`w-40 px-2 py-1 rounded border ${t.border} ${t.inputBg} block`}
                          />
                          <input
                            value={row.companyPhone}
                            onChange={(e) => setField({ companyPhone: e.target.value })}
                            placeholder="Telepon"
                            className={`w-40 px-2 py-1 rounded border ${t.border} ${t.inputBg} block font-mono`}
                          />
                        </td>
                        <td className="py-1.5 px-1 space-y-1">
                          <input
                            value={row.picName}
                            onChange={(e) => setField({ picName: e.target.value })}
                            placeholder="Nama PIC"
                            className={`w-32 px-2 py-1 rounded border ${t.border} ${t.inputBg} block`}
                          />
                          <input
                            value={row.picPhone}
                            onChange={(e) => setField({ picPhone: e.target.value })}
                            placeholder="WA PIC"
                            className={`w-32 px-2 py-1 rounded border ${t.border} ${t.inputBg} block font-mono`}
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <select
                            value={row.customerSource}
                            onChange={(e) =>
                              setField({ customerSource: e.target.value as CustomerSource })
                            }
                            className={`w-32 px-1.5 py-1 rounded border ${t.border} ${t.inputBg}`}
                          >
                            {CUSTOMER_SOURCES.map((src) => (
                              <option key={src} value={src}>
                                {src}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1">
                          <select
                            value={row.assignedStaff}
                            onChange={(e) => setField({ assignedStaff: e.target.value })}
                            className={`w-28 px-1.5 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                          >
                            {internalStaffUsers.map((u) => (
                              <option key={u.identifier} value={u.identifier}>
                                {u.identifier}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1 space-y-1">
                          <select
                            value={row.prospectStatus}
                            onChange={(e) =>
                              setField({ prospectStatus: e.target.value as B2bProspectStatus })
                            }
                            className={`w-28 px-1.5 py-1 rounded border ${t.border} ${t.inputBg} block`}
                          >
                            {B2B_PROSPECT_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.isCustomer}
                              onChange={(e) => setField({ isCustomer: e.target.checked })}
                              className="accent-[#9A6B3F]"
                            />
                            Klien Resmi
                          </label>
                        </td>
                        <td className="py-1.5 px-1">
                          <select
                            value={row.loyaltyTier}
                            onChange={(e) =>
                              setField({ loyaltyTier: e.target.value as LoyaltyTier })
                            }
                            className={`w-28 px-1.5 py-1 rounded border ${t.border} ${t.inputBg} font-bold`}
                          >
                            {(['Reguler', 'Copper', 'Silver', 'Gold'] as LoyaltyTier[]).map(
                              (tierOpt) => (
                                <option key={tierOpt} value={tierOpt}>
                                  {getLoyaltyTierDisplayLabel(tierOpt)} ({getTierDiscount(tierOpt)}%)
                                </option>
                              )
                            )}
                          </select>
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="number"
                            min={0}
                            value={row.estimatedValueIdr}
                            onChange={(e) =>
                              setField({
                                estimatedValueIdr: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={`w-32 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                          />
                          <p className={`text-[9.5px] font-mono mt-0.5 ${t.textSec}`}>
                            Net: {formatIdr(Math.round(row.estimatedValueIdr * (1 - tierPct / 100)))}
                          </p>
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            value={row.cooperationNotes}
                            onChange={(e) => setField({ cooperationNotes: e.target.value })}
                            className={`w-40 px-2 py-1 rounded border ${t.border} ${t.inputBg}`}
                          />
                        </td>
                        <td className="py-1.5 pl-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const nextPics = c.pics.length
                                ? c.pics.map((p, idx) =>
                                    idx === 0
                                      ? {
                                          ...p,
                                          fullName: row.picName.trim() || p.fullName,
                                          whatsappPhone: row.picPhone.trim() || p.whatsappPhone,
                                        }
                                      : p
                                  )
                                : [
                                    {
                                      id: Date.now(),
                                      fullName: row.picName.trim() || 'PIC Utama',
                                      jobTitle: 'Procurement',
                                      department: 'Pengadaan',
                                      whatsappPhone: row.picPhone.trim() || '-',
                                      email: row.companyEmail.trim() || '-',
                                      relationshipNotes: '',
                                      isPrimary: true,
                                    },
                                  ];
                              const pct = getTierDiscount(row.loyaltyTier);
                              const label = getLoyaltyTierDisplayLabel(row.loyaltyTier);
                              const netVal = Math.max(
                                0,
                                Math.round(row.estimatedValueIdr * (1 - pct / 100))
                              );
                              onUpdateCompany(c.id, {
                                ptName: row.ptName.trim() || c.ptName,
                                brandName: row.brandName.trim(),
                                industry: row.industry.trim() || c.industry,
                                city: row.city,
                                companyPhone: row.companyPhone.trim(),
                                companyEmail: row.companyEmail.trim(),
                                pics: nextPics,
                                customerSource: row.customerSource,
                                assignedStaff: row.assignedStaff,
                                prospectStatus: row.prospectStatus,
                                isCustomer: row.isCustomer,
                                loyaltyTier: row.loyaltyTier,
                                loyaltyDiscountPercent: pct,
                                discountPercent: pct,
                                discountFixedIdr: 0,
                                discountCode: pct > 0 ? `B2B-${label.toUpperCase()}` : undefined,
                                discountNote:
                                  pct > 0 ? `Diskon otomatis Tier ${label} (${pct}%)` : undefined,
                                discountedValueIdr: netVal,
                                estimatedValueIdr: row.estimatedValueIdr,
                                cooperationNotes: row.cooperationNotes.trim(),
                              });
                              setClientEdits((prev) => {
                                const next = { ...prev };
                                delete next[c.id];
                                return next;
                              });
                              onShowToast(`Perubahan kolom ${row.ptName} berhasil disimpan.`);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 ${
                              isDirty
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : 'bg-[#9A6B3F] text-[#FAF8F4]'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            Simpan
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Pembelian B2B Editable */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold">
                  1. Data Pembelian Klien B2B ({flatB2bOrders.length}) — Editable Semua Kolom (Min. 20 unit)
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px] min-w-[1060px]">
                    <thead>
                      <tr className={`border-b ${t.border} text-[10px] ${t.textSec}`}>
                        <th className="py-2 pr-2 font-bold">No. &amp; Perusahaan</th>
                        <th className="py-2 px-1.5 font-bold">Produk / Layanan</th>
                        <th className="py-2 px-1.5 font-bold">Qty (&ge;20)</th>
                        <th className="py-2 px-1.5 font-bold">Bruto (IDR)</th>
                        <th className="py-2 px-1.5 font-bold">Diskon (%)</th>
                        <th className="py-2 px-1.5 font-bold">Net (IDR)</th>
                        <th className="py-2 px-1.5 font-bold">Status Bayar</th>
                        <th className="py-2 px-1.5 font-bold">Tanggal</th>
                        <th className="py-2 px-1.5 font-bold">PIC</th>
                        <th className="py-2 px-1.5 font-bold">Catatan</th>
                        <th className="py-2 pl-2 font-bold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/5 dark:divide-white/5">
                      {flatB2bOrders.map(({ company: c, order: o }) => {
                        const key = `${c.id}-${o.id}`;
                        const row = b2bOrderEdits[key] || {
                          productName: o.productName,
                          qty: Math.max(20, o.qty),
                          grossAmountIdr: o.grossAmountIdr,
                          discountPercent: o.discountPercent || 0,
                          paymentStatus: o.paymentStatus,
                          orderDate: o.orderDate,
                          createdBy: o.createdBy,
                          notes: o.notes || '',
                        };
                        const setField = (patch: Partial<typeof row>) =>
                          setB2bOrderEdits((prev) => ({ ...prev, [key]: { ...row, ...patch } }));
                        const previewNet = Math.max(
                          0,
                          Math.round(row.grossAmountIdr * (1 - row.discountPercent / 100))
                        );
                        return (
                          <tr key={key} className="align-top hover:bg-black/[0.015] dark:hover:bg-white/[0.015]">
                            <td className="py-1.5 pr-1.5">
                              <span className="font-mono font-bold block">{o.orderNumber}</span>
                              <span className={`text-[10px] ${t.textSec}`}>{c.ptName}</span>
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                value={row.productName}
                                onChange={(e) => setField({ productName: e.target.value })}
                                className={`w-44 px-2 py-1 rounded border ${t.border} ${t.inputBg}`}
                              />
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                type="number"
                                min={20}
                                value={row.qty}
                                onChange={(e) =>
                                  setField({ qty: Math.max(20, Number(e.target.value) || 20) })
                                }
                                className={`w-16 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                type="number"
                                min={0}
                                value={row.grossAmountIdr}
                                onChange={(e) =>
                                  setField({
                                    grossAmountIdr: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`w-28 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                type="number"
                                min={0}
                                max={80}
                                value={row.discountPercent}
                                onChange={(e) =>
                                  setField({
                                    discountPercent: Math.min(
                                      80,
                                      Math.max(0, Number(e.target.value) || 0)
                                    ),
                                  })
                                }
                                className={`w-14 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-1.5 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {formatIdr(previewNet)}
                            </td>
                            <td className="py-1.5 px-1">
                              <select
                                value={row.paymentStatus}
                                onChange={(e) =>
                                  setField({
                                    paymentStatus: e.target.value as B2bCompanyOrder['paymentStatus'],
                                  })
                                }
                                className={`w-28 px-1.5 py-1 rounded border ${t.border} ${t.inputBg}`}
                              >
                                {(
                                  [
                                    'Lunas',
                                    'Termin',
                                    'Termin B2B',
                                    'Menunggu Pembayaran',
                                    'Dibatalkan',
                                  ] as const
                                ).map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                type="date"
                                value={row.orderDate}
                                onChange={(e) => setField({ orderDate: e.target.value })}
                                className={`px-1.5 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                value={row.createdBy}
                                onChange={(e) => setField({ createdBy: e.target.value })}
                                className={`w-20 px-1.5 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                value={row.notes}
                                onChange={(e) => setField({ notes: e.target.value })}
                                className={`w-36 px-2 py-1 rounded border ${t.border} ${t.inputBg}`}
                              />
                            </td>
                            <td className="py-1.5 pl-1.5 text-right whitespace-nowrap space-x-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateB2bOrder?.(c.id, o.id, row);
                                  setB2bOrderEdits((prev) => {
                                    const next = { ...prev };
                                    delete next[key];
                                    return next;
                                  });
                                }}
                                className={`px-2 py-1 rounded text-[10px] font-extrabold ${
                                  b2bOrderEdits[key]
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-[#9A6B3F] text-[#FAF8F4]'
                                }`}
                              >
                                Simpan
                              </button>
                              {onDeleteB2bOrder && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteB2bOrder(c.id, o.id)}
                                  className="px-2 py-1 rounded border border-red-500/35 text-[10px] font-bold text-red-600 dark:text-red-400"
                                >
                                  Hapus
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Pembelian Storefront Portal Editable */}
              <div className="space-y-1.5 pt-2 border-t border-black/10 dark:border-white/10">
                <p className="text-[11px] font-bold">
                  2. Data Pembelian Akun Pelanggan Portal ({visibleStoreOrders.length}) — Editable Semua Kolom
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px] min-w-[1180px]">
                    <thead>
                      <tr className={`border-b ${t.border} text-[10px] ${t.textSec}`}>
                        <th className="py-2 pr-2 font-bold">No. Order</th>
                        <th className="py-2 px-1.5 font-bold">Nama Perusahaan</th>
                        <th className="py-2 px-1.5 font-bold">Nama &amp; Email Pelanggan</th>
                        <th className="py-2 px-1.5 font-bold">Telepon &amp; Wilayah</th>
                        <th className="py-2 px-1.5 font-bold">Qty Item #1 (&ge;20)</th>
                        <th className="py-2 px-1.5 font-bold">Metode &amp; Status Bayar</th>
                        <th className="py-2 px-1.5 font-bold">Status Order</th>
                        <th className="py-2 px-1.5 font-bold">Kode &amp; Diskon (IDR)</th>
                        <th className="py-2 px-1.5 font-bold">Ongkir &amp; Total</th>
                        <th className="py-2 px-1.5 font-bold">Catatan</th>
                        <th className="py-2 pl-2 font-bold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/5 dark:divide-white/5">
                      {visibleStoreOrders.map((ord) => {
                        const row = storeOrderEdits[ord.orderNumber] || {
                          companyName: ord.companyName || '',
                          customerName: ord.customerName || '',
                          customerEmail: ord.customerEmail || '',
                          customerPhone: ord.customerPhone || '',
                          city: normalizeJakartaCity(ord.city) || 'Jakarta Selatan',
                          firstItemQty: Math.max(20, ord.items[0]?.qty || 20),
                          paymentMethod: ord.paymentMethod || 'Transfer Bank BCA',
                          paymentStatus: ord.paymentStatus,
                          orderStatus: ord.orderStatus || 'Selesai',
                          discountCode: ord.discountCode || '',
                          discountAmount: ord.discountAmount || 0,
                          shippingFee: ord.shippingFee || 0,
                          notes: ord.notes || '',
                        };
                        const setField = (patch: Partial<typeof row>) =>
                          setStoreOrderEdits((prev) => ({
                            ...prev,
                            [ord.orderNumber]: { ...row, ...patch },
                          }));
                        const baseItem = ord.items[0];
                        const restSubtotal = ord.items
                          .slice(1)
                          .reduce((s, it) => s + it.unitPrice * it.qty, 0);
                        const estSubtotal =
                          (baseItem ? baseItem.unitPrice * row.firstItemQty : ord.subtotalAmount || ord.totalAmount) +
                          restSubtotal;
                        const estTotal = Math.max(0, estSubtotal - row.discountAmount + row.shippingFee);
                        return (
                          <tr
                            key={ord.orderNumber}
                            className="align-top hover:bg-black/[0.015] dark:hover:bg-white/[0.015]"
                          >
                            <td className="py-1.5 pr-1.5 font-mono font-bold">
                              {ord.orderNumber}
                              <span className={`block text-[9.5px] font-normal ${t.textSec}`}>
                                {ord.items[0]?.name || '-'}
                              </span>
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                value={row.companyName}
                                onChange={(e) => setField({ companyName: e.target.value })}
                                placeholder="Nama Perusahaan"
                                className={`w-36 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-semibold`}
                              />
                            </td>
                            <td className="py-1.5 px-1 space-y-1">
                              <input
                                value={row.customerName}
                                onChange={(e) => setField({ customerName: e.target.value })}
                                className={`w-36 px-2 py-1 rounded border ${t.border} ${t.inputBg} block`}
                              />
                              <input
                                value={row.customerEmail}
                                onChange={(e) => setField({ customerEmail: e.target.value })}
                                className={`w-36 px-2 py-1 rounded border ${t.border} ${t.inputBg} block`}
                              />
                            </td>
                            <td className="py-1.5 px-1 space-y-1">
                              <input
                                value={row.customerPhone}
                                onChange={(e) => setField({ customerPhone: e.target.value })}
                                className={`w-32 px-2 py-1 rounded border ${t.border} ${t.inputBg} block font-mono`}
                              />
                              <select
                                value={row.city}
                                onChange={(e) => setField({ city: e.target.value })}
                                className={`w-32 px-1.5 py-1 rounded border ${t.border} ${t.inputBg} block`}
                              >
                                {JAKARTA_AREAS.map((area) => (
                                  <option key={area} value={area}>
                                    {area}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                type="number"
                                min={20}
                                value={row.firstItemQty}
                                onChange={(e) =>
                                  setField({
                                    firstItemQty: Math.max(20, Number(e.target.value) || 20),
                                  })
                                }
                                className={`w-16 px-2 py-1 rounded border ${t.border} ${t.inputBg} font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-1 space-y-1">
                              <input
                                value={row.paymentMethod}
                                onChange={(e) => setField({ paymentMethod: e.target.value })}
                                className={`w-32 px-2 py-1 rounded border ${t.border} ${t.inputBg} block`}
                              />
                              <select
                                value={row.paymentStatus}
                                onChange={(e) =>
                                  setField({
                                    paymentStatus: e.target.value as StoreOrder['paymentStatus'],
                                  })
                                }
                                className={`w-32 px-1.5 py-1 rounded border ${t.border} ${t.inputBg} block`}
                              >
                                {(
                                  [
                                    'Lunas',
                                    'Termin',
                                    'Termin B2B',
                                    'Menunggu Pembayaran',
                                    'Dibatalkan',
                                  ] as const
                                ).map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-1">
                              <select
                                value={row.orderStatus}
                                onChange={(e) => setField({ orderStatus: e.target.value })}
                                className={`w-28 px-1.5 py-1 rounded border ${t.border} ${t.inputBg}`}
                              >
                                {[
                                  'Menunggu Pembayaran',
                                  'Diproses',
                                  'Pengiriman',
                                  'Selesai',
                                  'Dibatalkan',
                                ].map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-1 space-y-1">
                              <input
                                value={row.discountCode}
                                onChange={(e) => setField({ discountCode: e.target.value })}
                                placeholder="Kode"
                                className={`w-28 px-2 py-1 rounded border ${t.border} ${t.inputBg} block font-mono`}
                              />
                              <input
                                type="number"
                                min={0}
                                value={row.discountAmount}
                                onChange={(e) =>
                                  setField({
                                    discountAmount: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`w-28 px-2 py-1 rounded border ${t.border} ${t.inputBg} block font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-1 space-y-1">
                              <input
                                type="number"
                                min={0}
                                value={row.shippingFee}
                                onChange={(e) =>
                                  setField({
                                    shippingFee: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`w-24 px-2 py-1 rounded border ${t.border} ${t.inputBg} block font-mono`}
                              />
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 block">
                                {formatIdr(estTotal)}
                              </span>
                            </td>
                            <td className="py-1.5 px-1">
                              <input
                                value={row.notes}
                                onChange={(e) => setField({ notes: e.target.value })}
                                className={`w-36 px-2 py-1 rounded border ${t.border} ${t.inputBg}`}
                              />
                            </td>
                            <td className="py-1.5 pl-1.5 text-right">
                              <button
                                type="button"
                                disabled={!onUpdateStoreOrder || savingStoreOrderNo === ord.orderNumber}
                                onClick={async () => {
                                  if (!onUpdateStoreOrder) return;
                                  setSavingStoreOrderNo(ord.orderNumber);
                                  try {
                                    const updatedItems = ord.items.map((it, idx) =>
                                      idx === 0 ? { ...it, qty: Math.max(20, row.firstItemQty) } : it
                                    );
                                    await onUpdateStoreOrder(ord.orderNumber, {
                                      companyName: row.companyName.trim(),
                                      customerName: row.customerName.trim(),
                                      customerEmail: row.customerEmail.trim(),
                                      customerPhone: row.customerPhone.trim(),
                                      city: row.city,
                                      items: updatedItems,
                                      paymentMethod: row.paymentMethod.trim(),
                                      paymentStatus: row.paymentStatus,
                                      orderStatus: row.orderStatus,
                                      discountCode: row.discountCode.trim(),
                                      discountAmount: row.discountAmount,
                                      shippingFee: row.shippingFee,
                                      notes: row.notes.trim(),
                                    });
                                    setStoreOrderEdits((prev) => {
                                      const next = { ...prev };
                                      delete next[ord.orderNumber];
                                      return next;
                                    });
                                  } catch (err) {
                                    onShowToast(
                                      err instanceof Error
                                        ? err.message
                                        : 'Gagal memperbarui pesanan portal.'
                                    );
                                  } finally {
                                    setSavingStoreOrderNo(null);
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold disabled:opacity-50 ${
                                  storeOrderEdits[ord.orderNumber]
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-[#9A6B3F] text-[#FAF8F4]'
                                }`}
                              >
                                {savingStoreOrderNo === ord.orderNumber ? '...' : 'Simpan'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

