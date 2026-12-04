import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Minus,
  Search,
  Settings2,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  EMPLOYEE_MONTHLY_REVENUE_TARGET_IDR,
  EarlyWarningHandlingStatus,
  EarlyWarningSeverity,
  EarlyWarningThresholdConfig,
  EmployeeEwsReport,
  EmployeeEwsStatus,
  EmployeeEwsTrend,
  RuangrupaCrmDatabase,
  ThemeTokens,
} from '../types/crm';
import { DEFAULT_EARLY_WARNING_THRESHOLDS, formatIdr } from '../data/seedData';
import { apiClient } from '../utils/apiClient';
import {
  EvaluatedWarningItem,
  evaluateEarlyWarnings,
  evaluateEmployeeRevenueWarnings,
} from '../utils/crmKpiEngine';
import { GlinCard } from './GlinUiPrimitives';
import { TremorLineChart } from './TremorCharts';

interface CrmEarlyWarningModuleProps {
  t: ThemeTokens;
  db: RuangrupaCrmDatabase;
  isAdmin: boolean;
  onDbUpdated: (nextDb: RuangrupaCrmDatabase) => void;
  onShowToast: (msg: string) => void;
}

const PAGE_SIZE = 10;

export default function CrmEarlyWarningModule({
  t,
  db,
  isAdmin,
  onDbUpdated,
  onShowToast,
}: CrmEarlyWarningModuleProps) {
  // Strictly Admin-only access guard
  if (!isAdmin) {
    return (
      <GlinCard variant="matte" t={t} className="p-6 text-center space-y-2">
        <Lock className="w-7 h-7 mx-auto text-[#9A6B3F]" />
        <h3 className="text-sm font-extrabold">Akses Terbatas Khusus Administrator</h3>
        <p className={`text-xs ${t.textSec}`}>
          Fitur Early Warning System hanya tersedia pada akun Admin untuk pemantauan target &amp; risiko performa.
        </p>
      </GlinCard>
    );
  }

  const [ewsTab, setEwsTab] = useState<'employee' | 'customer'>('employee');

  // =========================================================================
  // TAB 1: EMPLOYEE MONTHLY REVENUE EARLY WARNING (TARGET Rp30.000.000)
  // =========================================================================
  const empEws = useMemo(() => evaluateEmployeeRevenueWarnings(db), [db]);
  const [empStatusFilter, setEmpStatusFilter] = useState<'ALL' | EmployeeEwsStatus>('ALL');
  const [empSearch, setEmpSearch] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [companyChartIdx, setCompanyChartIdx] = useState<number | null>(null);
  const [empChartIdx, setEmpChartIdx] = useState<number | null>(null);

  const selectedEmployee: EmployeeEwsReport | null = useMemo(() => {
    if (!selectedEmpId) return null;
    return empEws.employees.find((e) => e.identifier === selectedEmpId) || null;
  }, [empEws.employees, selectedEmpId]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return empEws.employees.filter((e) => {
      if (empStatusFilter !== 'ALL' && e.ewsStatus !== empStatusFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.identifier.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q)
      );
    });
  }, [empEws.employees, empStatusFilter, empSearch]);

  const companyLineData = useMemo(
    () =>
      empEws.company12MonthTrend.map((pt) => ({
        label: pt.label,
        value: pt.revenueIdr,
        secondaryValue: pt.targetTotalIdr,
      })),
    [empEws.company12MonthTrend]
  );

  const employeeStatusBadge = (status: EmployeeEwsStatus, customLabel?: string) => {
    if (status === 'Achieved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-600/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-extrabold whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3" />
          {customLabel || 'Target Tercapai'}
        </span>
      );
    }
    if (status === 'Warning') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-600/35 bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold whitespace-nowrap">
          <AlertTriangle className="w-3 h-3" />
          {customLabel || 'Warning (Kuning)'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-red-600/35 bg-red-500/15 text-red-700 dark:text-red-400 text-[10px] font-extrabold whitespace-nowrap">
        <ShieldAlert className="w-3 h-3" />
        {customLabel || 'Perlu Perhatian'}
      </span>
    );
  };

  const trendBadge = (trend: EmployeeEwsTrend) => {
    if (trend === 'Trending Up') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold whitespace-nowrap">
          <TrendingUp className="w-3 h-3" />
          Trending Up
        </span>
      );
    }
    if (trend === 'Trending Down') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/12 text-red-700 dark:text-red-400 text-[10px] font-bold whitespace-nowrap">
          <TrendingDown className="w-3 h-3" />
          Trending Down
        </span>
      );
    }
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${t.surfaceVar} ${t.textSec} text-[10px] font-bold whitespace-nowrap`}>
        <Minus className="w-3 h-3" />
        Stable
      </span>
    );
  };

  // =========================================================================
  // TAB 2: CUSTOMER CHURN & COMPLAINT EARLY WARNING (EXISTING FEATURES KEPT)
  // =========================================================================
  const { warnings, countsBySeverity } = useMemo(() => evaluateEarlyWarnings(db), [db]);
  const thresholds: EarlyWarningThresholdConfig =
    db.earlyWarningThresholds || DEFAULT_EARLY_WARNING_THRESHOLDS;

  const [severityFilter, setSeverityFilter] = useState<'ALL' | EarlyWarningSeverity>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EarlyWarningHandlingStatus>('ALL');
  const [page, setPage] = useState(1);

  const [showThresholdForm, setShowThresholdForm] = useState(false);
  const [draftTh, setDraftTh] = useState<EarlyWarningThresholdConfig>(thresholds);
  const [savingTh, setSavingTh] = useState(false);

  const [editingAlertKey, setEditingAlertKey] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<EarlyWarningHandlingStatus>('Ditindaklanjuti');
  const [editNotes, setEditNotes] = useState('');
  const [savingCase, setSavingCase] = useState(false);

  const filteredWarnings = useMemo(
    () =>
      warnings.filter((w) => {
        if (severityFilter !== 'ALL' && w.severity !== severityFilter) return false;
        if (statusFilter !== 'ALL' && w.handlingStatus !== statusFilter) return false;
        return true;
      }),
    [warnings, severityFilter, statusFilter]
  );

  const totalPages = Math.max(1, Math.ceil(filteredWarnings.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedWarnings = useMemo(
    () => filteredWarnings.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredWarnings, safePage]
  );

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTh(true);
    try {
      const res = await apiClient.updateEarlyWarningThresholds({
        ...draftTh,
        furnitureInactivityDays: Math.max(60, draftTh.furnitureInactivityDays),
      });
      onDbUpdated(res.db);
      setShowThresholdForm(false);
      onShowToast('Ambang batas Early Warning berhasil diperbarui.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal menyimpan ambang batas.');
    } finally {
      setSavingTh(false);
    }
  };

  const handleSaveCase = async (item: EvaluatedWarningItem) => {
    setSavingCase(true);
    try {
      const res = await apiClient.updateEarlyWarningCase({
        alertKey: item.alertKey,
        companyId: item.companyId,
        companyName: item.companyName,
        issueType: item.issueType,
        decliningIndicator: item.decliningIndicator,
        prevValue: item.prevValue,
        currValue: item.currValue,
        pctChange: item.pctChange,
        severity: item.severity,
        recommendedAction: item.recommendedAction,
        handlingStatus: editStatus,
        handlingNotes: editNotes.trim(),
      });
      onDbUpdated(res.db);
      setEditingAlertKey(null);
      onShowToast(`Status penanganan peringatan ${item.companyName} diperbarui.`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal memperbarui status penanganan.');
    } finally {
      setSavingCase(false);
    }
  };

  const severityBadgeClass = (sev: EarlyWarningSeverity) => {
    if (sev === 'Critical') {
      return 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-600/35';
    }
    if (sev === 'Warning') {
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-600/35';
    }
    return 'bg-[#EFEAE0] dark:bg-white/10 text-[#6E685F] dark:text-[#B8AFA2] border-[#DDD4C4] dark:border-white/15';
  };

  return (
    <div className="space-y-4">
      {/* Top Mode Switcher: Employee Revenue EWS vs Customer Churn EWS */}
      <GlinCard variant="matte" t={t} className="p-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold flex items-center gap-1.5">
            <ShieldAlert className={`w-4 h-4 ${t.primary}`} />
            Early Warning System (Khusus Admin)
          </h2>
          <p className={`text-[11px] ${t.textSec}`}>
            Pemantauan otomatis target pendapatan karyawan (min. {formatIdr(EMPLOYEE_MONTHLY_REVENUE_TARGET_IDR)}/bulan) &amp; risiko churn pelanggan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setEwsTab('employee')}
            className={`px-3 py-1.5 rounded-xl font-bold border inline-flex items-center gap-1.5 ${
              ewsTab === 'employee'
                ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                : `${t.border} ${t.surfaceVar}`
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Target &amp; Performa Karyawan
            {empEws.belowTargetCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[9px] font-mono">
                {empEws.belowTargetCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setEwsTab('customer')}
            className={`px-3 py-1.5 rounded-xl font-bold border inline-flex items-center gap-1.5 ${
              ewsTab === 'customer'
                ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                : `${t.border} ${t.surfaceVar}`
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Peringatan Pelanggan
            {countsBySeverity.Critical + countsBySeverity.Warning > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[9px] font-mono">
                {countsBySeverity.Critical + countsBySeverity.Warning}
              </span>
            )}
          </button>
        </div>
      </GlinCard>

      {/* =================================================================== */}
      {/* TAB 1: EMPLOYEE MONTHLY REVENUE EARLY WARNING SYSTEM                */}
      {/* =================================================================== */}
      {ewsTab === 'employee' && (
        <>
          {selectedEmployee ? (
            /* 6. DETAIL PERFORMA KARYAWAN */
            <div className="space-y-4">
              <GlinCard variant="matte" t={t} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEmpId(null);
                      setEmpChartIdx(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surfaceVar} text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#9A6B3F]`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Kembali ke Ringkasan Karyawan
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    {employeeStatusBadge(selectedEmployee.ewsStatus, selectedEmployee.statusLabel)}
                    {trendBadge(selectedEmployee.trendDirection)}
                  </div>
                </div>

                {/* Employee Identity */}
                <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar} flex flex-wrap items-center justify-between gap-3`}>
                  <div>
                    <p className={`text-[10.5px] font-mono uppercase ${t.textSec}`}>
                      {selectedEmployee.employeeCode} · @{selectedEmployee.identifier} · {selectedEmployee.statusAccount}
                    </p>
                    <h3 className="text-base font-extrabold">{selectedEmployee.fullName}</h3>
                    <p className={`text-xs ${t.textSec}`}>
                      {selectedEmployee.position} · {selectedEmployee.department}
                    </p>
                    {selectedEmployee.statusReason && (
                      <p className={`text-[11px] mt-1 font-medium ${t.text}`}>
                        {selectedEmployee.statusReason}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className={`text-[10.5px] ${t.textSec}`}>
                      Bulan Evaluasi: {empEws.currentMonthLabel}
                      {empEws.daysElapsed && empEws.daysInMonth
                        ? ` (Hari ke-${empEws.daysElapsed}/${empEws.daysInMonth})`
                        : ''}
                    </p>
                    <p className="text-lg font-extrabold font-mono tabular-nums">
                      {formatIdr(selectedEmployee.actualRevenueIdr)}
                    </p>
                    <p className={`text-[11px] font-mono tabular-nums ${t.primary}`}>
                      {selectedEmployee.achievementPct.toFixed(1)}% dari Target Penuh {formatIdr(selectedEmployee.targetRevenueIdr)}
                    </p>
                    {selectedEmployee.proRatedTargetIdr !== undefined && (
                      <p className={`text-[10.5px] font-mono tabular-nums ${t.textSec}`}>
                        Target progres berjalan: {formatIdr(selectedEmployee.proRatedTargetIdr)} (
                        {(selectedEmployee.proRatedAchievementPct ?? 0).toFixed(1)}%)
                      </p>
                    )}
                  </div>
                </div>

                {/* Metric Summary Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5">
                  <div className={`p-3 rounded-xl border ${t.border} ${t.surface}`}>
                    <span className={`text-[10px] ${t.textSec}`}>Target Bulanan</span>
                    <p className="text-xs font-extrabold font-mono tabular-nums mt-0.5">
                      {formatIdr(selectedEmployee.targetRevenueIdr)}
                    </p>
                  </div>
                  <div className={`p-3 rounded-xl border ${t.border} ${t.surface}`}>
                    <span className={`text-[10px] ${t.textSec}`}>Pendapatan Bulan Ini</span>
                    <p className="text-xs font-extrabold font-mono tabular-nums mt-0.5">
                      {formatIdr(selectedEmployee.actualRevenueIdr)}
                    </p>
                  </div>
                  <div className={`p-3 rounded-xl border ${t.border} ${t.surface}`}>
                    <span className={`text-[10px] ${t.textSec}`}>Total 12 Bulan</span>
                    <p className="text-xs font-extrabold font-mono tabular-nums mt-0.5">
                      {formatIdr(selectedEmployee.totalRevenue12mIdr)}
                    </p>
                  </div>
                  <div className={`p-3 rounded-xl border ${t.border} ${t.surface}`}>
                    <span className={`text-[10px] ${t.textSec}`}>Rata-rata 12 Bulan</span>
                    <p className="text-xs font-extrabold font-mono tabular-nums mt-0.5">
                      {formatIdr(selectedEmployee.avgRevenue12mIdr)}
                    </p>
                  </div>
                  <div className={`p-3 rounded-xl border ${t.border} ${t.surface}`}>
                    <span className={`text-[10px] ${t.textSec}`}>Tertinggi ({selectedEmployee.highestMonth.label})</span>
                    <p className="text-xs font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {formatIdr(selectedEmployee.highestMonth.revenueIdr)}
                    </p>
                  </div>
                  <div className={`p-3 rounded-xl border ${t.border} ${t.surface}`}>
                    <span className={`text-[10px] ${t.textSec}`}>Terendah ({selectedEmployee.lowestMonth.label})</span>
                    <p className="text-xs font-extrabold font-mono tabular-nums text-red-700 dark:text-red-400 mt-0.5">
                      {formatIdr(selectedEmployee.lowestMonth.revenueIdr)}
                    </p>
                  </div>
                </div>

                {/* Month-over-Month Comparison Banner */}
                <div className={`p-3 rounded-xl border ${t.border} ${t.surface} flex flex-wrap items-center justify-between gap-2 text-xs`}>
                  <span>
                    Perbandingan <strong>{empEws.currentMonthLabel}</strong> vs <strong>{empEws.prevMonthLabel}</strong>:
                  </span>
                  <span className="font-mono tabular-nums font-bold">
                    {formatIdr(selectedEmployee.prevMonthRevenueIdr)} → {formatIdr(selectedEmployee.actualRevenueIdr)} (
                    {selectedEmployee.momDiffIdr >= 0 ? '+' : ''}
                    {formatIdr(selectedEmployee.momDiffIdr)} /{' '}
                    {selectedEmployee.momChangePct !== null
                      ? `${selectedEmployee.momChangePct > 0 ? '+' : ''}${selectedEmployee.momChangePct.toFixed(1)}%`
                      : 'Data pembanding belum tersedia'}
                    )
                  </span>
                </div>
              </GlinCard>

              {/* 12-Month Line Chart */}
              <GlinCard variant="matte" t={t} className="p-4 space-y-3">
                <div>
                  <h4 className="text-xs font-extrabold">
                    Grafik Garis Tren Pendapatan 12 Bulan Terakhir — {selectedEmployee.fullName}
                  </h4>
                  <p className={`text-[10.5px] ${t.textSec}`}>
                    Garis solid menunjukkan pendapatan aktual per bulan dari transaksi database; garis putus-putus adalah target Rp30.000.000/bulan.
                  </p>
                </div>
                <TremorLineChart
                  t={t}
                  data={selectedEmployee.monthlyHistory.map((m) => ({
                    label: m.label,
                    value: m.revenueIdr,
                    secondaryValue: selectedEmployee.targetRevenueIdr,
                  }))}
                  selectedIndex={empChartIdx}
                  onSelectPoint={(idx) => setEmpChartIdx((prev) => (prev === idx ? null : idx))}
                  primaryLabel="Pendapatan Aktual (IDR)"
                  secondaryLabel="Target Bulanan (Rp30 Jt)"
                  secondaryDashed
                />
              </GlinCard>

              {/* Monthly History Table + Recommendations & Warning History */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <GlinCard variant="matte" t={t} className="lg:col-span-7 p-4 space-y-2.5">
                  <h4 className="text-xs font-extrabold">Histori Pendapatan Bulanan (12 Bulan Terakhir)</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className={`border-b ${t.border} text-[10.5px] ${t.textSec}`}>
                          <th className="py-2 pr-2 font-bold">Bulan</th>
                          <th className="py-2 px-2 font-bold text-right">Order</th>
                          <th className="py-2 px-2 font-bold text-right">Pendapatan</th>
                          <th className="py-2 px-2 font-bold text-right">% Target</th>
                          <th className="py-2 px-2 font-bold text-right">MoM</th>
                          <th className="py-2 pl-2 font-bold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5 dark:divide-white/5">
                        {selectedEmployee.monthlyHistory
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
                                className={`py-2 px-2 text-right font-mono tabular-nums ${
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
                              <td className="py-2 pl-2 text-right">{employeeStatusBadge(pt.status)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </GlinCard>

                <div className="lg:col-span-5 space-y-4">
                  {/* Recommendations */}
                  <GlinCard variant="matte" t={t} className="p-4 space-y-2.5">
                    <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                      <ClipboardCheck className={`w-4 h-4 ${t.primary}`} />
                      Rekomendasi Tindakan &amp; Perbaikan Otomatis
                    </h4>
                    <ul className="space-y-1.5 text-xs">
                      {selectedEmployee.recommendations.map((rec, idx) => (
                        <li
                          key={idx}
                          className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} text-[11px] leading-snug`}
                        >
                          {idx + 1}. {rec}
                        </li>
                      ))}
                    </ul>
                  </GlinCard>

                  {/* Warning History */}
                  <GlinCard variant="matte" t={t} className="p-4 space-y-2.5">
                    <h4 className="text-xs font-extrabold flex items-center gap-1.5">
                      <BellRing className={`w-4 h-4 ${t.primary}`} />
                      Riwayat Peringatan ({selectedEmployee.warningHistory.length})
                    </h4>
                    {selectedEmployee.warningHistory.length === 0 ? (
                      <p className={`text-xs ${t.textSec}`}>
                        Tidak ada riwayat peringatan target atau penurunan performa selama 12 bulan.
                      </p>
                    ) : (
                      <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                        {selectedEmployee.warningHistory.map((wh) => (
                          <div
                            key={wh.id}
                            className={`p-2.5 rounded-xl border ${
                              wh.severity === 'Critical'
                                ? 'border-red-600/35 bg-red-500/8'
                                : 'border-amber-600/35 bg-amber-500/8'
                            } text-[11px] space-y-0.5`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-extrabold">{wh.title}</span>
                              <span className="font-mono text-[10px]">{wh.monthLabel}</span>
                            </div>
                            <p className={t.textSec}>{wh.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </GlinCard>
                </div>
              </div>
            </div>
          ) : (
            /* 5. DASHBOARD MONITORING RINGKASAN & TABEL KARYAWAN */
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <GlinCard variant="matte" t={t} className="p-3.5">
                  <p className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Target Tercapai / Sesuai Laju
                  </p>
                  <p className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                    {empEws.achievedCount} Karyawan
                  </p>
                  <p className={`text-[10px] mt-0.5 ${t.textSec}`}>
                    ≥ 100% target progres / penuh
                  </p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-3.5">
                  <p className={`text-[10.5px] font-semibold ${t.textSec}`}>Belum Capai Target Penuh</p>
                  <p className="text-lg font-extrabold font-mono tabular-nums mt-1">
                    {empEws.belowTargetCount} Karyawan
                  </p>
                  <p className={`text-[10px] mt-0.5 ${t.textSec}`}>
                    Dari {empEws.totalEmployees} staf aktif
                  </p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-3.5">
                  <p className="text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">
                    Sedang Berjalan (Warning)
                  </p>
                  <p className="text-lg font-extrabold font-mono tabular-nums text-amber-800 dark:text-amber-300 mt-1">
                    {empEws.warningCount} Karyawan
                  </p>
                  <p className={`text-[10px] mt-0.5 ${t.textSec}`}>75%–99% progres tanggal</p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-3.5">
                  <p className="text-[10.5px] font-semibold text-red-700 dark:text-red-400">
                    Perlu Perhatian (Critical)
                  </p>
                  <p className="text-lg font-extrabold font-mono tabular-nums text-red-700 dark:text-red-400 mt-1">
                    {empEws.criticalCount} Karyawan
                  </p>
                  <p className={`text-[10px] mt-0.5 ${t.textSec}`}>Tertinggal &lt; 75% progres</p>
                </GlinCard>

                <GlinCard variant="matte" t={t} className="p-3.5 col-span-2 lg:col-span-1">
                  <p className={`text-[10.5px] font-semibold ${t.textSec}`}>Rata-rata Pendapatan Tim</p>
                  <p className={`text-base font-extrabold font-mono tabular-nums mt-1 ${t.primary}`}>
                    {formatIdr(empEws.avgEmployeeRevenueIdr)}
                  </p>
                  <p className={`text-[10px] mt-0.5 ${t.textSec}`}>
                    {empEws.currentMonthLabel}
                    {empEws.daysElapsed && empEws.daysInMonth
                      ? ` · Hari ke-${empEws.daysElapsed}/${empEws.daysInMonth}`
                      : ''}
                  </p>
                </GlinCard>
              </div>

              {/* Company 12-Month Trend Line Chart + Active Performance Decline Alerts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <GlinCard variant="matte" t={t} className="lg:col-span-7 p-4 space-y-3">
                  <div>
                    <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                      <TrendingUp className={`w-4 h-4 ${t.primary}`} />
                      Grafik Tren Pendapatan Perusahaan (12 Bulan Terakhir)
                    </h3>
                    <p className={`text-[10.5px] ${t.textSec}`}>
                      Akumulasi pendapatan transaksi sah seluruh tim per bulan vs akumulasi target ({empEws.totalEmployees} × Rp30 Jt)
                    </p>
                  </div>
                  <TremorLineChart
                    t={t}
                    data={companyLineData}
                    selectedIndex={companyChartIdx}
                    onSelectPoint={(idx) => setCompanyChartIdx((prev) => (prev === idx ? null : idx))}
                    primaryLabel="Pendapatan Perusahaan (IDR)"
                    secondaryLabel="Total Target Tim"
                    secondaryDashed
                  />
                </GlinCard>

                <GlinCard variant="matte" t={t} className="lg:col-span-5 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                      <BellRing className={`w-4 h-4 ${t.primary}`} />
                      Notifikasi Peringatan Penurunan Performa
                    </h3>
                    <span className="font-mono text-[10.5px] font-bold text-red-700 dark:text-red-400">
                      {empEws.dashboardAlerts.length} deteksi
                    </span>
                  </div>
                  {empEws.dashboardAlerts.length === 0 ? (
                    <div className={`p-4 rounded-xl border border-dashed ${t.border} text-center text-xs ${t.textSec}`}>
                      Seluruh karyawan mencapai target dan tidak ada penurunan performa bulan ini.
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                      {empEws.dashboardAlerts.map((alert) => (
                        <button
                          key={alert.id}
                          type="button"
                          onClick={() => setSelectedEmpId(alert.employeeIdentifier)}
                          className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                            alert.severity === 'Critical'
                              ? 'border-red-600/35 bg-red-500/8 hover:bg-red-500/12'
                              : 'border-amber-600/35 bg-amber-500/8 hover:bg-amber-500/12'
                          } space-y-0.5 text-[11px]`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold">
                              {alert.employeeName} (@{alert.employeeIdentifier})
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold ${
                                alert.severity === 'Critical'
                                  ? 'bg-red-600 text-white'
                                  : 'bg-amber-600 text-white'
                              }`}
                            >
                              {alert.severity}
                            </span>
                          </div>
                          <p className="font-bold">{alert.title}</p>
                          <p className={t.textSec}>{alert.detail}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </GlinCard>
              </div>

              {/* Employee Monitoring Table */}
              <GlinCard variant="matte" t={t} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold">
                      Monitoring Target Pendapatan &amp; Tren 12 Bulan Karyawan ({empEws.currentMonthLabel})
                    </h3>
                    <p className={`text-[10.5px] ${t.textSec}`}>
                      Klik nama karyawan untuk membuka halaman detail performa, grafik 12 bulan, riwayat peringatan, dan rekomendasi tindakan.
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
                      onChange={(e) => setEmpStatusFilter(e.target.value as 'ALL' | EmployeeEwsStatus)}
                      className={`px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                    >
                      <option value="ALL">Semua Status</option>
                      <option value="Critical">Perlu Perhatian (&lt;75% progres)</option>
                      <option value="Warning">Sedang Berjalan (75–99% progres)</option>
                      <option value="Achieved">Target Tercapai / Sesuai Laju</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className={`border-b ${t.border} text-[10.5px] ${t.textSec}`}>
                        <th className="py-2 pr-3 font-bold">Nama Karyawan</th>
                        <th className="py-2 px-2 font-bold text-right">Target / Bln</th>
                        <th className="py-2 px-2 font-bold text-right">Aktual ({empEws.currentMonthLabel})</th>
                        <th className="py-2 px-2 font-bold text-right">Pencapaian</th>
                        <th className="py-2 px-2 font-bold">Status Early Warning</th>
                        <th className="py-2 px-2 font-bold text-right">Vs {empEws.prevMonthLabel}</th>
                        <th className="py-2 px-2 font-bold text-right">Rata-rata 12 Bln</th>
                        <th className="py-2 px-2 font-bold">Indikator Tren</th>
                        <th className="py-2 pl-2 font-bold">Rekomendasi Utama</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/5 dark:divide-white/5">
                      {filteredEmployees.map((emp) => (
                        <tr key={emp.identifier} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-3">
                            <button
                              type="button"
                              onClick={() => setSelectedEmpId(emp.identifier)}
                              className={`text-left font-extrabold hover:underline ${t.primary}`}
                            >
                              {emp.fullName}
                            </button>
                            <span className={`block text-[10px] font-mono ${t.textSec}`}>
                              @{emp.identifier} · {emp.employeeCode}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            <span>{formatIdr(emp.targetRevenueIdr)}</span>
                            {emp.proRatedTargetIdr !== undefined && (
                              <span className={`block text-[10px] ${t.textSec}`}>
                                Progres: {formatIdr(emp.proRatedTargetIdr)}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold">
                            {formatIdr(emp.actualRevenueIdr)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            <span className="font-extrabold">{emp.achievementPct.toFixed(1)}%</span>
                            <div className="w-20 ml-auto h-1.5 rounded-full bg-black/10 dark:bg-white/10 mt-1 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  emp.ewsStatus === 'Achieved'
                                    ? 'bg-emerald-600'
                                    : emp.ewsStatus === 'Warning'
                                    ? 'bg-amber-500'
                                    : 'bg-red-600'
                                }`}
                                style={{ width: `${Math.min(100, emp.achievementPct)}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-2">
                            {employeeStatusBadge(emp.ewsStatus, emp.statusLabel)}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                              emp.momDiffIdr > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : emp.momDiffIdr < 0
                                ? 'text-red-700 dark:text-red-400'
                                : t.textSec
                            }`}
                          >
                            {emp.momDiffIdr >= 0 ? '+' : ''}
                            {formatIdr(emp.momDiffIdr)}
                            <span className="block text-[10px]">
                              {emp.momChangePct !== null
                                ? `${emp.momChangePct > 0 ? '+' : ''}${emp.momChangePct.toFixed(1)}%`
                                : 'Belum ada pembanding'}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {formatIdr(emp.avgRevenue12mIdr)}
                          </td>
                          <td className="py-2.5 px-2">{trendBadge(emp.trendDirection)}</td>
                          <td className="py-2.5 pl-2 max-w-[230px]">
                            <p className="text-[11px] leading-snug line-clamp-2">
                              {emp.recommendations[0]}
                            </p>
                            <button
                              type="button"
                              onClick={() => setSelectedEmpId(emp.identifier)}
                              className={`text-[10px] font-bold mt-0.5 hover:underline ${t.primary}`}
                            >
                              Buka Detail Performa →
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </GlinCard>
            </div>
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* TAB 2: CUSTOMER CHURN & COMPLAINT EARLY WARNING (PRESERVED)         */}
      {/* =================================================================== */}
      {ewsTab === 'customer' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <GlinCard variant="matte" t={t} className="p-3.5">
              <p className={`text-[10.5px] font-semibold ${t.textSec}`}>Total Peringatan Aktif</p>
              <p className="text-lg font-extrabold font-mono tabular-nums mt-1">{warnings.length}</p>
              <p className={`text-[10px] mt-0.5 ${t.textSec}`}>
                Siklus furnitur {thresholds.furnitureInactivityDays} hari
              </p>
            </GlinCard>

            <GlinCard variant="matte" t={t} className="p-3.5">
              <p className="text-[10.5px] font-semibold text-red-700 dark:text-red-400">Critical</p>
              <p className="text-lg font-extrabold font-mono tabular-nums mt-1 text-red-700 dark:text-red-400">
                {countsBySeverity.Critical}
              </p>
              <p className={`text-[10px] mt-0.5 ${t.textSec}`}>Risiko churn / keluhan berulang</p>
            </GlinCard>

            <GlinCard variant="matte" t={t} className="p-3.5">
              <p className="text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">Warning</p>
              <p className="text-lg font-extrabold font-mono tabular-nums mt-1 text-amber-800 dark:text-amber-300">
                {countsBySeverity.Warning}
              </p>
              <p className={`text-[10px] mt-0.5 ${t.textSec}`}>Penurunan frekuensi / engagement</p>
            </GlinCard>

            <GlinCard variant="matte" t={t} className="p-3.5 flex flex-col justify-between">
              <div>
                <p className={`text-[10.5px] font-semibold ${t.textSec}`}>Informasi</p>
                <p className="text-lg font-extrabold font-mono tabular-nums mt-1">
                  {countsBySeverity.Informasi}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftTh(thresholds);
                  setShowThresholdForm((v) => !v);
                }}
                className="mt-2 px-2.5 py-1 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] text-[10.5px] font-bold inline-flex items-center justify-center gap-1"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Atur Threshold
              </button>
            </GlinCard>
          </div>

          {showThresholdForm && (
            <GlinCard variant="matte" t={t} className="p-4 space-y-3">
              <div>
                <h3 className="text-xs font-extrabold">Konfigurasi Ambang Batas Peringatan (Siklus Furnitur)</h3>
                <p className={`text-[10.5px] ${t.textSec}`}>
                  Pelanggan furnitur memiliki siklus pembelian ulang lebih panjang dibanding ritel harian (minimal 60 hari).
                </p>
              </div>
              <form onSubmit={handleSaveThresholds} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Tidak Aktif Furnitur (hari)</span>
                  <input
                    type="number"
                    min={60}
                    value={draftTh.furnitureInactivityDays}
                    onChange={(e) =>
                      setDraftTh((s) => ({ ...s, furnitureInactivityDays: Number(e.target.value) || 180 }))
                    }
                    className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Pelanggan Loyal Pasif (hari)</span>
                  <input
                    type="number"
                    min={30}
                    value={draftTh.loyalInactivityDays}
                    onChange={(e) =>
                      setDraftTh((s) => ({ ...s, loyalInactivityDays: Number(e.target.value) || 120 }))
                    }
                    className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Turun Frekuensi (%)</span>
                  <input
                    type="number"
                    min={5}
                    max={95}
                    value={draftTh.frequencyDropPct}
                    onChange={(e) =>
                      setDraftTh((s) => ({ ...s, frequencyDropPct: Number(e.target.value) || 25 }))
                    }
                    className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Turun Retensi (pp)</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={draftTh.retentionDropPct}
                    onChange={(e) =>
                      setDraftTh((s) => ({ ...s, retentionDropPct: Number(e.target.value) || 10 }))
                    }
                    className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className={`text-[10px] font-semibold ${t.textSec}`}>Turun Email Open (%)</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={draftTh.emailOpenDropPct}
                    onChange={(e) =>
                      setDraftTh((s) => ({ ...s, emailOpenDropPct: Number(e.target.value) || 15 }))
                    }
                    className={`w-full px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg} font-mono`}
                  />
                </label>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={savingTh}
                    className="w-full py-1.5 px-3 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] font-extrabold"
                  >
                    {savingTh ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            </GlinCard>
          )}

          <GlinCard variant="matte" t={t} className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                  <ShieldAlert className={`w-4 h-4 ${t.primary}`} />
                  Daftar Peringatan Dini Hubungan Pelanggan
                </h3>
                <p className={`text-[10.5px] ${t.textSec}`}>
                  Deteksi berbasis aturan dari perubahan nilai antar periode transaksi, aktivitas Tim Internal, email open rate, dan keluhan terbuka.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <select
                  value={severityFilter}
                  onChange={(e) => {
                    setSeverityFilter(e.target.value as 'ALL' | EarlyWarningSeverity);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg}`}
                >
                  <option value="ALL">Semua Keparahan</option>
                  <option value="Critical">Critical</option>
                  <option value="Warning">Warning</option>
                  <option value="Informasi">Informasi</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'ALL' | EarlyWarningHandlingStatus);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl border ${t.border} ${t.inputBg}`}
                >
                  <option value="ALL">Semua Status Penanganan</option>
                  <option value="Baru">Baru</option>
                  <option value="Ditindaklanjuti">Ditindaklanjuti</option>
                  <option value="Selesai">Selesai</option>
                  <option value="Diabaikan">Diabaikan</option>
                </select>
              </div>
            </div>

            {filteredWarnings.length === 0 ? (
              <div className={`p-6 rounded-xl border border-dashed ${t.border} text-center space-y-1`}>
                <CheckCircle2 className="w-6 h-6 mx-auto text-emerald-600" />
                <p className="text-xs font-bold">Tidak ada peringatan dini pada filter ini.</p>
                <p className={`text-[11px] ${t.textSec}`}>
                  Seluruh indikator hubungan pelanggan berada dalam ambang siklus yang sehat.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pagedWarnings.map((item) => {
                  const isEditing = editingAlertKey === item.alertKey;
                  return (
                    <div
                      key={item.alertKey}
                      className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2 text-xs`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${severityBadgeClass(
                                item.severity
                              )}`}
                            >
                              <AlertTriangle className="w-3 h-3" />
                              {item.severity}
                            </span>
                            <span className="font-extrabold">{item.companyName}</span>
                            {item.companyId > 0 && (
                              <span className={`font-mono text-[10px] ${t.textSec}`}>
                                ID #{item.companyId}
                              </span>
                            )}
                          </div>
                          <p className="font-bold text-xs pt-0.5">{item.issueType}</p>
                        </div>
                        <div className="text-right space-y-0.5">
                          <span className={`block text-[10px] font-mono ${t.textSec}`}>
                            {item.alertDate}
                          </span>
                          <span className={`inline-block text-[10.5px] font-bold ${t.primary}`}>
                            Status: {item.handlingStatus}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div>
                          <span className={`block text-[10px] ${t.textSec}`}>Indikator Menurun</span>
                          <span className="font-semibold">{item.decliningIndicator}</span>
                        </div>
                        <div>
                          <span className={`block text-[10px] ${t.textSec}`}>Periode Sebelumnya</span>
                          <span className="font-mono font-semibold">{item.prevValue}</span>
                        </div>
                        <div>
                          <span className={`block text-[10px] ${t.textSec}`}>Periode Sekarang</span>
                          <span className="font-mono font-bold">{item.currValue}</span>
                        </div>
                        <div>
                          <span className={`block text-[10px] ${t.textSec}`}>Perubahan</span>
                          <span className="font-mono font-bold">
                            {item.pctChange === null
                              ? 'Belum ada pembanding'
                              : `${item.pctChange > 0 ? '+' : ''}${item.pctChange}%`}
                          </span>
                        </div>
                      </div>

                      <div className={`p-2.5 rounded-lg border ${t.border} ${t.surface} space-y-1`}>
                        <p className="text-[11px]">
                          <strong>Rekomendasi Tindak Lanjut:</strong> {item.recommendedAction}
                        </p>
                        {item.handlingNotes && (
                          <p className={`text-[10.5px] ${t.textSec}`}>
                            <strong>Catatan Penanganan ({item.updatedBy || 'Tim'}):</strong>{' '}
                            {item.handlingNotes}
                          </p>
                        )}
                        {item.activityHistory.length > 0 && (
                          <p className={`text-[10px] ${t.textSec}`}>
                            Riwayat Aktivitas Terakhir: {item.activityHistory[0].date} · [
                            {item.activityHistory[0].channel}] {item.activityHistory[0].summary}
                          </p>
                        )}
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingAlertKey(null);
                            } else {
                              setEditingAlertKey(item.alertKey);
                              setEditStatus(item.handlingStatus);
                              setEditNotes(item.handlingNotes);
                            }
                          }}
                          className={`px-3 py-1 rounded-lg border ${t.border} ${t.surface} text-[11px] font-bold hover:border-[#9A6B3F]`}
                        >
                          {isEditing ? 'Batal' : 'Perbarui Status Penanganan'}
                        </button>
                      </div>

                      {isEditing && (
                        <div className={`p-2.5 rounded-lg border ${t.border} ${t.surface} grid grid-cols-1 sm:grid-cols-4 gap-2 items-center`}>
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as EarlyWarningHandlingStatus)}
                            className={`px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                          >
                            <option value="Baru">Baru</option>
                            <option value="Ditindaklanjuti">Ditindaklanjuti</option>
                            <option value="Selesai">Selesai</option>
                            <option value="Diabaikan">Diabaikan</option>
                          </select>
                          <input
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Catatan tindak lanjut tim..."
                            className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border ${t.border} ${t.inputBg}`}
                          />
                          <button
                            type="button"
                            disabled={savingCase}
                            onClick={() => handleSaveCase(item)}
                            className="py-1.5 px-3 rounded-lg bg-[#9A6B3F] text-[#FAF8F4] font-bold"
                          >
                            {savingCase ? 'Menyimpan...' : 'Simpan Status'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-[11px]">
                <span className={`font-mono tabular-nums ${t.textSec}`}>
                  Halaman {safePage} dari {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className={`px-3 py-1 rounded-lg border ${t.border} ${t.surfaceVar} disabled:opacity-40 font-semibold`}
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className={`px-3 py-1 rounded-lg border ${t.border} ${t.surfaceVar} disabled:opacity-40 font-semibold`}
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </GlinCard>
        </>
      )}
    </div>
  );
}
