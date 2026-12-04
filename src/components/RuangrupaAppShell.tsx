import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Award,
  BarChart3,
  Box,
  Building2,
  CheckCircle2,
  ChevronDown,
  Globe,
  LifeBuoy,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageSquareHeart,
  MessageSquarePlus,
  MessageSquareText,
  Moon,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sun,
  Tag,
  TrendingUp,
  Truck,
  UserCheck,
} from 'lucide-react';
import {
  AuthSessionUser,
  B2bActivity,
  B2bCompany,
  B2bCompanyDraft,
  B2bCompanyOrder,
  CompanySettings,
  RuangrupaCrmDatabase,
  StoreOrder,
  StoreProduct,
  UtmParams,
  WorkScheduleItem,
} from '../types/crm';
import { getSidebarMeta, NavKey, SidebarGroup, SidebarItem } from '../types/navigation';
import { getThemeTokens } from '../utils/theme';
import {
  computeDeadlineMsFromIso,
  INITIAL_DB,
  loadCrmDb,
  resetCrmDb,
  saveCrmDb,
  syncClientWorkNotifications,
} from '../data/seedData';
import { apiClient, setMemoryAuthToken } from '../utils/apiClient';
import {
  calculateB2bDiscountPricing,
  evaluateEarlyWarnings,
  evaluateEmployeeRevenueWarnings,
  getB2bLoyaltyTier,
  isCompletedPaidOrder,
} from '../utils/crmKpiEngine';
import AdminDashboard, { AdminSectionKey } from './AdminDashboard';
import AnonymousFeedbackModal from './AnonymousFeedbackModal';
import AppSidebar from './AppSidebar';
import AuthLoginCard, { CustomerRegisterPayload } from './AuthLoginCard';
import CatalogManagerSection, { ProductEditorPayload } from './CatalogManagerSection';
import CrmB2bModule, {
  InitialCompanyScheduleInput,
  InternalStaffUserOption,
  NewWorkSchedulePayload,
} from './CrmB2bModule';
import CrmEarlyWarningModule from './CrmEarlyWarningModule';
import CrmEngagementModule from './CrmEngagementModule';
import CrmKpiDashboardModule from './CrmKpiDashboardModule';
import CrmLocationTrendsModule from './CrmLocationTrendsModule';
import CrmLoyaltyModule from './CrmLoyaltyModule';
import CustomerPortalModule, { CartItem, CustomerSectionKey } from './CustomerPortalModule';
import Furniture3DStudio from './Furniture3DStudio';
import { GlinAvatar } from './GlinUiPrimitives';
import InternalAnalyticsDashboard from './InternalAnalyticsDashboard';
import {
  CrmAnalyticsIcon,
  CrmB2bIcon,
  CrmCustomersIcon,
  CrmProductsIcon,
  CrmSalesIcon,
  CrmScheduleIcon,
  CrmSettingsIcon,
  CrmWorkNotifIcon,
} from './InternalIcons';
import { LiquidGlassFxConfig } from './LiquidGlass';
import LogoutConfirmModal from './LogoutConfirmModal';
import WorkspaceSettingsSection from './WorkspaceSettingsSection';

interface RuangrupaAppShellProps {
  darkTheme: boolean;
  onToggleDarkTheme: () => void;
  glassConfig?: LiquidGlassFxConfig;
  onUpdateGlassConfig?: (patch: Partial<LiquidGlassFxConfig>) => void;
  onResetGlassConfig?: () => void;
}

const CART_STORAGE_KEY = 'ruangrupa_living_cart_v1';

function formatTodayIndo(): string {
  const d = new Date();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export default function RuangrupaAppShell({
  darkTheme,
  onToggleDarkTheme,
  glassConfig,
  onUpdateGlassConfig,
  onResetGlassConfig,
}: RuangrupaAppShellProps) {
  const t = getThemeTokens(darkTheme);

  // Auth State
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [loginId, setLoginId] = useState('A');
  const [loginPassword, setLoginPassword] = useState('internal');
  const [loginCompanyName, setLoginCompanyName] = useState('PT Ruangrupa Karya Bersama');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // CRM DB State
  const [db, setDb] = useState<RuangrupaCrmDatabase>(() => loadCrmDb());
  const [dbLoading, setDbLoading] = useState(false);
  const syncTimerRef = useRef<number | null>(null);
  const [capturedUtm] = useState<UtmParams | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source') || undefined;
    const utmMedium = params.get('utm_medium') || undefined;
    const utmCampaign = params.get('utm_campaign') || undefined;
    const utmContent = params.get('utm_content') || undefined;
    const utmTerm = params.get('utm_term') || undefined;
    if (!utmSource && !utmMedium && !utmCampaign && !utmContent && !utmTerm) return null;
    return {
      utm_source: utmSource,
      utm_medium: utmMedium,
      utm_campaign: utmCampaign,
      utm_content: utmContent,
      utm_term: utmTerm,
      landingPath: window.location.pathname,
      capturedAtMs: Date.now(),
    };
  });

  // Navigation & Chrome State
  const [activeNav, setActiveNav] = useState<NavKey>('crm:dashboard');
  const [selected3dProductId, setSelected3dProductId] = useState<number>(
    () => db.products[0]?.id || 1
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [logoutAllDevices, setLogoutAllDevices] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [resettingDb, setResettingDb] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const openCustomer3D = useCallback((productId: number) => {
    setSelected3dProductId(productId);
    setActiveNav('customer:studio3d');
  }, []);

  const openInternal3D = useCallback((productId: number) => {
    setSelected3dProductId(productId);
    setActiveNav('crm:studio3d');
  }, []);

  // Shopping Cart State (Customer Storefront — MOQ 20 units per product)
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed
            .filter((i) => Number(i?.productId) > 0 && Number(i?.qty) > 0)
            .map((i) => ({
              productId: Number(i.productId),
              qty: Math.max(20, Math.floor(Number(i.qty) || 20)),
            }))
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // ignore storage quota errors
    }
  }, [cartItems]);

  const totalCartQty = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.qty, 0),
    [cartItems]
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  const handleAddToCart = useCallback(
    (product: StoreProduct, qty = 20) => {
      if (product.stock < 20) {
        showToast(
          product.stock <= 0
            ? `Stok ${product.name} sedang habis.`
            : `Stok ${product.name} tersisa ${product.stock} (kurang dari MOQ 20 unit).`
        );
        return;
      }
      setCartItems((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        const currentQty = existing ? existing.qty : 0;
        const delta = existing ? Math.max(1, Math.floor(qty)) : Math.max(20, Math.floor(qty));
        const nextQty = Math.min(product.stock, Math.max(20, currentQty + delta));
        if (existing) {
          return prev.map((i) => (i.productId === product.id ? { ...i, qty: nextQty } : i));
        }
        return [...prev, { productId: product.id, qty: nextQty }];
      });
      showToast(`${product.name} ditambahkan ke keranjang (Min. 20 unit).`);
    },
    [showToast]
  );

  const handleUpdateCartQty = useCallback((productId: number, qty: number) => {
    if (qty <= 0) {
      setCartItems((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    const clampedQty = Math.max(20, Math.floor(qty));
    setCartItems((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, qty: clampedQty } : i))
    );
  }, []);

  const handleRemoveCartItem = useCallback(
    (productId: number) => {
      setCartItems((prev) => prev.filter((i) => i.productId !== productId));
      showToast('Produk dihapus dari keranjang.');
    },
    [showToast]
  );

  const handleClearCart = useCallback(() => {
    setCartItems([]);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  const hydrateInternalCrm = useCallback(async () => {
    setDbLoading(true);
    try {
      const res = await apiClient.getInternalCrmDb();
      if (res?.db) {
        setDb(res.db);
        saveCrmDb(res.db);
      }
    } catch {
      const fallback = loadCrmDb();
      setDb(fallback);
    } finally {
      setDbLoading(false);
    }
  }, []);

  // Bootstrap session on initial mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await apiClient.getMe();
        if (!active) return;
        setMemoryAuthToken(me.token);
        setAuthUser(me.user);
        if (me.user.role === 'customer') {
          setActiveNav('customer:catalog');
        } else if (me.user.role === 'admin') {
          setActiveNav('admin:sales');
          await hydrateInternalCrm();
        } else {
          setActiveNav('crm:dashboard');
          await hydrateInternalCrm();
        }
      } catch {
        setMemoryAuthToken(null);
      } finally {
        if (active) setAuthChecking(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [hydrateInternalCrm]);

  // Persist DB mutations both locally & to backend (debounced)
  const commitDbUpdate = useCallback(
    (updater: (prev: RuangrupaCrmDatabase) => RuangrupaCrmDatabase, immediateSync = false) => {
      setDb((prev) => {
        const next = updater(prev);
        const syncedNotifs = syncClientWorkNotifications(
          next.workSchedules,
          next.workNotifications
        );
        const finalized: RuangrupaCrmDatabase = {
          ...next,
          workNotifications: syncedNotifs,
        };
        saveCrmDb(finalized);

        if (syncTimerRef.current) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        const push = () => {
          apiClient.syncInternalCrmDb(finalized).catch(() => {
            // Keep local cache if offline/transient error
          });
        };
        if (immediateSync) {
          push();
        } else {
          syncTimerRef.current = window.setTimeout(push, 350);
        }
        return finalized;
      });
    },
    []
  );

  // Overdue work schedules badge count
  const overdueSchedulesCount = useMemo(() => {
    const now = Date.now();
    return db.workSchedules.filter((s) => s.status !== 'Selesai' && now > s.deadlineMs).length;
  }, [db.workSchedules]);

  const internalStaffUsers = useMemo<InternalStaffUserOption[]>(() => {
    const staffFromUsers = db.users
      .filter((u) => u.role === 'staff' && u.status === 'Active')
      .map((u) => ({
        identifier: u.identifier,
        fullName: u.fullName,
        department: u.department,
      }));
    if (staffFromUsers.length > 0) return staffFromUsers;
    return INITIAL_DB.users
      .filter((u) => u.role === 'staff')
      .map((u) => ({
        identifier: u.identifier,
        fullName: u.fullName,
        department: u.department,
      }));
  }, [db.users]);

  // Auth Handlers
  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!loginId.trim() || !loginPassword) {
      setAuthError('Masukkan username/email dan kata sandi Anda.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await apiClient.login({
        identifier: loginId.trim(),
        password: loginPassword,
        companyName: loginCompanyName.trim(),
      });
      setMemoryAuthToken(res.token);
      setAuthUser(res.user);
      setLoginPassword('');
      if (res.user.role === 'customer') {
        setActiveNav('customer:catalog');
      } else if (res.user.role === 'admin') {
        setActiveNav('admin:sales');
        await hydrateInternalCrm();
      } else {
        setActiveNav('crm:dashboard');
        await hydrateInternalCrm();
      }
      showToast(`Selamat datang, ${res.user.fullName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk ke sistem.';
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegisterSubmit = async (payload: CustomerRegisterPayload) => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await apiClient.registerCustomer({
        identifier: payload.identifier.trim() || undefined,
        fullName: payload.fullName.trim(),
        companyName: payload.companyName.trim(),
        email: payload.email.trim(),
        phone: payload.phone.trim(),
        city: payload.city,
        password: payload.password,
      });
      setMemoryAuthToken(res.token);
      setAuthUser(res.user);
      setActiveNav('customer:catalog');
      showToast(`Akun perusahaan ${res.user.companyName || payload.companyName} berhasil didaftarkan!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mendaftarkan akun pelanggan.';
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [accountMenuOpen]);

  const openLogoutModal = useCallback(() => {
    setAccountMenuOpen(false);
    setLogoutAllDevices(false);
    setLogoutModalOpen(true);
  }, []);

  const handleLogout = async (allDevices = false) => {
    setLoggingOut(true);
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    try {
      await apiClient.logout(allDevices);
    } catch {
      // ignore logout error and clear local session state
    } finally {
      setLoggingOut(false);
    }
    setMemoryAuthToken(null);
    setAuthUser(null);
    setAccountMenuOpen(false);
    setLogoutModalOpen(false);
    setLogoutAllDevices(false);
    setMobileDrawerOpen(false);
    setLoginPassword('');
    showToast(
      allDevices
        ? 'Berhasil log out akun dan mengakhiri seluruh sesi perangkat lain.'
        : 'Anda telah berhasil log out dari akun.'
    );
  };

  // CRM Mutation Callbacks
  const handleDbSynced = useCallback((nextDb: RuangrupaCrmDatabase) => {
    setDb(nextDb);
    saveCrmDb(nextDb);
  }, []);

  const handleSaveDraft = useCallback(
    (draft: B2bCompanyDraft | null) => {
      commitDbUpdate((prev) => ({ ...prev, b2bDraft: draft }));
    },
    [commitDbUpdate]
  );

  const handleAddCompany = useCallback(
    (
      companyInput: Omit<B2bCompany, 'id' | 'createdAt' | 'activities'>,
      initialSchedule?: InitialCompanyScheduleInput
    ) => {
      const nowMs = Date.now();
      const todayLabel = formatTodayIndo();
      commitDbUpdate((prev) => {
        const nextCompanyId = prev.b2bCompanies.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        const newCompany: B2bCompany = {
          ...companyInput,
          id: nextCompanyId,
          createdAt: todayLabel,
          createdAtMs: nowMs,
          activities: [
            {
              id: 1,
              activityType: 'Communication',
              channel: 'CRM',
              summary: 'Registrasi Prospek Perusahaan Baru',
              detail:
                companyInput.initialCommunicationNote ||
                `Prospek ${companyInput.ptName} didaftarkan oleh ${companyInput.assignedStaff}.`,
              isFollowUpDone: true,
              createdBy: authUser?.identifier || companyInput.assignedStaff || 'System',
              createdAt: todayLabel,
            },
          ],
          orders: companyInput.orders ?? [],
        };

        let nextSchedules = prev.workSchedules;
        if (initialSchedule && initialSchedule.activityTitle.trim()) {
          const nextSchedId = prev.workSchedules.reduce((m, s) => Math.max(m, s.id), 0) + 1;
          const picUser = internalStaffUsers.find(
            (u) => u.identifier === initialSchedule.picUsername
          );
          const schedItem: WorkScheduleItem = {
            id: nextSchedId,
            scheduleCode: `SCH-${String(nextSchedId).padStart(3, '0')}`,
            companyId: nextCompanyId,
            ptName: newCompany.ptName,
            brandName: newCompany.brandName,
            industry: newCompany.industry,
            city: newCompany.city,
            companyPicName: newCompany.pics[0]?.fullName || '',
            companyPicPhone: newCompany.pics[0]?.whatsappPhone || '',
            picUsername: initialSchedule.picUsername,
            picFullName: picUser?.fullName || `Karyawan ${initialSchedule.picUsername}`,
            activityTitle: initialSchedule.activityTitle.trim(),
            notes: initialSchedule.notes.trim(),
            scheduledDate: initialSchedule.scheduledDate,
            dueDate: initialSchedule.dueDate,
            dueTime: initialSchedule.dueTime,
            deadlineMs: computeDeadlineMsFromIso(
              initialSchedule.dueDate,
              initialSchedule.dueTime
            ),
            status: 'Terjadwal',
            completedAt: '',
            completedAtMs: null,
            createdBy: authUser?.identifier || 'System',
            createdAt: todayLabel,
            createdAtMs: nowMs,
          };
          nextSchedules = [schedItem, ...prev.workSchedules];
        }

        return {
          ...prev,
          b2bCompanies: [newCompany, ...prev.b2bCompanies],
          workSchedules: nextSchedules,
          b2bDraft: null,
        };
      }, true);
    },
    [authUser?.identifier, commitDbUpdate, internalStaffUsers]
  );

  const handleUpdateCompany = useCallback(
    (id: number, updated: Partial<B2bCompany>) => {
      commitDbUpdate((prev) => ({
        ...prev,
        b2bCompanies: prev.b2bCompanies.map((c) => (c.id === id ? { ...c, ...updated } : c)),
      }));
    },
    [commitDbUpdate]
  );

  const handleConvertToCustomer = useCallback(
    (id: number, approvedAtIso?: string) => {
      const nowMs = Date.now();
      const todayLabel = formatTodayIndo();
      const approvedIso = approvedAtIso || new Date(nowMs).toISOString().slice(0, 10);
      const parsedApprovedMs = Date.parse(`${approvedIso}T10:00:00+07:00`);
      const approvedMs = Number.isFinite(parsedApprovedMs) ? parsedApprovedMs : nowMs;
      const actor = authUser?.identifier || 'Admin';

      commitDbUpdate((prev) => ({
        ...prev,
        b2bCompanies: prev.b2bCompanies.map((c) => {
          if (c.id !== id) return c;
          const nextActId = c.activities.reduce((m, a) => Math.max(m, a.id), 0) + 1;
          const paidCount = (c.orders || []).filter((o) => isCompletedPaidOrder(o)).length;
          const tierInfo = getB2bLoyaltyTier(paidCount, prev.loyaltyConfig);
          return {
            ...c,
            isCustomer: true,
            prospectStatus: 'Approve',
            completedPurchaseCount: paidCount,
            loyaltyTier: tierInfo.tier,
            loyaltyDiscountPercent: tierInfo.discountPercent,
            approvedAt: approvedIso,
            approvedAtMs: approvedMs,
            convertedAt: todayLabel,
            convertedBy: actor,
            activities: [
              {
                id: nextActId,
                activityType: 'Audit',
                channel: 'CRM',
                summary: 'Approve Menjadi Customer Perusahaan B2B Resmi',
                detail: `Disetujui per tanggal ${approvedIso} oleh ${actor}.`,
                isFollowUpDone: true,
                createdBy: actor,
                createdAt: todayLabel,
              },
              ...c.activities,
            ],
          };
        }),
      }), true);
    },
    [authUser?.identifier, commitDbUpdate]
  );

  const handleAddActivity = useCallback(
    (companyId: number, activity: Omit<B2bActivity, 'id' | 'createdAt'>) => {
      const todayLabel = formatTodayIndo();
      commitDbUpdate((prev) => ({
        ...prev,
        b2bCompanies: prev.b2bCompanies.map((c) => {
          if (c.id !== companyId) return c;
          const nextId = c.activities.reduce((m, a) => Math.max(m, a.id), 0) + 1;
          return {
            ...c,
            activities: [
              {
                ...activity,
                id: nextId,
                createdAt: todayLabel,
              },
              ...c.activities,
            ],
          };
        }),
      }));
    },
    [commitDbUpdate]
  );

  const handleToggleFollowUp = useCallback(
    (companyId: number, activityId: number, done: boolean) => {
      commitDbUpdate((prev) => ({
        ...prev,
        b2bCompanies: prev.b2bCompanies.map((c) => {
          if (c.id !== companyId) return c;
          return {
            ...c,
            activities: c.activities.map((a) =>
              a.id === activityId ? { ...a, isFollowUpDone: done } : a
            ),
          };
        }),
      }));
    },
    [commitDbUpdate]
  );

  const handleAddWorkSchedule = useCallback(
    (payload: NewWorkSchedulePayload) => {
      const nowMs = Date.now();
      const todayLabel = formatTodayIndo();
      commitDbUpdate((prev) => {
        const company = prev.b2bCompanies.find((c) => c.id === payload.companyId);
        if (!company) return prev;
        const picUser = internalStaffUsers.find((u) => u.identifier === payload.picUsername);
        const nextId = prev.workSchedules.reduce((m, s) => Math.max(m, s.id), 0) + 1;
        const item: WorkScheduleItem = {
          id: nextId,
          scheduleCode: `SCH-${String(nextId).padStart(3, '0')}`,
          companyId: company.id,
          ptName: company.ptName,
          brandName: company.brandName,
          industry: company.industry,
          city: company.city,
          companyPicName: company.pics[0]?.fullName || '',
          companyPicPhone: company.pics[0]?.whatsappPhone || '',
          picUsername: payload.picUsername,
          picFullName: picUser?.fullName || `Karyawan ${payload.picUsername}`,
          activityTitle: payload.activityTitle.trim(),
          notes: payload.notes.trim(),
          scheduledDate: payload.scheduledDate,
          dueDate: payload.dueDate,
          dueTime: payload.dueTime,
          deadlineMs: computeDeadlineMsFromIso(payload.dueDate, payload.dueTime),
          status: 'Terjadwal',
          completedAt: '',
          completedAtMs: null,
          createdBy: authUser?.identifier || 'System',
          createdAt: todayLabel,
          createdAtMs: nowMs,
        };
        return {
          ...prev,
          workSchedules: [item, ...prev.workSchedules],
        };
      }, true);
    },
    [authUser?.identifier, commitDbUpdate, internalStaffUsers]
  );

  const handleToggleWorkSchedule = useCallback(
    (scheduleId: number, done: boolean) => {
      const nowMs = Date.now();
      const todayLabel = formatTodayIndo();
      commitDbUpdate((prev) => ({
        ...prev,
        workSchedules: prev.workSchedules.map((s) =>
          s.id === scheduleId
            ? {
                ...s,
                status: done ? 'Selesai' : 'Terjadwal',
                completedAt: done ? todayLabel : '',
                completedAtMs: done ? nowMs : null,
              }
            : s
        ),
      }), true);
    },
    [commitDbUpdate]
  );

  const handleAddB2bOrder = useCallback(
    (
      companyId: number,
      order: Omit<B2bCompanyOrder, 'id' | 'orderNumber' | 'createdAt' | 'orderDateMs'>
    ) => {
      const todayLabel = formatTodayIndo();
      commitDbUpdate((prev) => {
        const company = prev.b2bCompanies.find((c) => c.id === companyId);
        if (!company || !company.isCustomer) return prev;
        const existingOrders = company.orders ?? [];
        const completedBefore = existingOrders.filter((o) => isCompletedPaidOrder(o)).length;
        const tierAtOrder = getB2bLoyaltyTier(completedBefore, prev.loyaltyConfig);

        const safeQty = Math.max(20, Math.floor(Number(order.qty) || 20));
        const gross = Math.max(0, Math.round(order.grossAmountIdr || 0));
        const requestedPct = order.loyaltyDiscountApplied
          ? tierAtOrder.discountPercent
          : Math.max(0, Math.min(100, Number(order.discountPercent) || 0));
        const effectivePct =
          tierAtOrder.discountPercent > 0
            ? tierAtOrder.discountPercent
            : requestedPct;
        const pricing = calculateB2bDiscountPricing({
          grossAmountIdr: gross,
          isCustomer: company.isCustomer,
          discountPercent: effectivePct,
          alreadyDiscounted: false,
        });

        const nextOrderId = existingOrders.reduce((m, o) => Math.max(m, o.id), 0) + 1;
        const parsedDateMs = Date.parse(`${order.orderDate}T10:00:00+07:00`);
        const orderDateMs = Number.isFinite(parsedDateMs) ? parsedDateMs : Date.now();
        const orderNumber = `ORD-2026-${String(companyId).padStart(2, '0')}${String(
          nextOrderId
        ).padStart(2, '0')}`;
        const createdOrder: B2bCompanyOrder = {
          ...order,
          qty: safeQty,
          id: nextOrderId,
          orderNumber,
          grossAmountIdr: pricing.grossAmountIdr,
          discountPercent: pricing.discountPercent,
          discountFixedIdr: pricing.discountAmountIdr,
          netAmountIdr: pricing.netAmountIdr,
          loyaltyTierAtOrder: tierAtOrder.tier,
          loyaltyDiscountApplied: pricing.loyaltyDiscountApplied,
          orderDateMs,
          createdAt: todayLabel,
        };
        const nextOrders = [createdOrder, ...existingOrders];
        const nextCompletedCount = nextOrders.filter((o) => isCompletedPaidOrder(o)).length;
        const nextTierInfo = getB2bLoyaltyTier(nextCompletedCount, prev.loyaltyConfig);

        const updatedProducts = prev.products.map((p) =>
          p.id === order.productId && isCompletedPaidOrder(createdOrder)
            ? { ...p, totalSold: p.totalSold + safeQty }
            : p
        );

        return {
          ...prev,
          products: updatedProducts,
          b2bCompanies: prev.b2bCompanies.map((c) =>
            c.id === companyId
              ? {
                  ...c,
                  orders: nextOrders,
                  completedPurchaseCount: nextCompletedCount,
                  loyaltyTier: nextTierInfo.tier,
                  loyaltyDiscountPercent: nextTierInfo.discountPercent,
                }
              : c
          ),
        };
      }, true);
    },
    [commitDbUpdate]
  );

  const handleUpdateB2bOrder = useCallback(
    (companyId: number, orderId: number, patch: Partial<B2bCompanyOrder>) => {
      commitDbUpdate((prev) => {
        const company = prev.b2bCompanies.find((c) => c.id === companyId);
        if (!company || !company.isCustomer) return prev;
        const nextOrders = (company.orders || []).map((ord) => {
          if (ord.id !== orderId) return ord;
          const nextQty =
            patch.qty !== undefined ? Math.max(20, Math.floor(Number(patch.qty) || 20)) : ord.qty;
          const nextGross =
            patch.grossAmountIdr !== undefined
              ? Math.max(0, Math.round(Number(patch.grossAmountIdr) || 0))
              : ord.grossAmountIdr;
          const nextPct =
            patch.discountPercent !== undefined
              ? Math.min(80, Math.max(0, Number(patch.discountPercent) || 0))
              : ord.discountPercent || 0;
          const nextDiscountIdr = Math.round(nextGross * (nextPct / 100));
          const nextNet =
            patch.netAmountIdr !== undefined && patch.grossAmountIdr === undefined && patch.discountPercent === undefined
              ? Math.max(0, Math.round(Number(patch.netAmountIdr) || 0))
              : Math.max(0, nextGross - nextDiscountIdr);
          const nextDateStr = patch.orderDate !== undefined ? patch.orderDate : ord.orderDate;
          const parsedMs = nextDateStr ? Date.parse(`${nextDateStr}T10:00:00+07:00`) : ord.orderDateMs;
          return {
            ...ord,
            ...patch,
            qty: nextQty,
            grossAmountIdr: nextGross,
            discountPercent: nextPct,
            discountFixedIdr: nextDiscountIdr,
            netAmountIdr: nextNet,
            orderDateMs: Number.isFinite(parsedMs) ? parsedMs : ord.orderDateMs,
          };
        });
        const nextCompletedCount = nextOrders.filter((o) => isCompletedPaidOrder(o)).length;
        const nextTierInfo = getB2bLoyaltyTier(nextCompletedCount, prev.loyaltyConfig);
        return {
          ...prev,
          b2bCompanies: prev.b2bCompanies.map((c) =>
            c.id === companyId
              ? {
                  ...c,
                  orders: nextOrders,
                  completedPurchaseCount: nextCompletedCount,
                  loyaltyTier: nextTierInfo.tier,
                  loyaltyDiscountPercent: nextTierInfo.discountPercent,
                }
              : c
          ),
        };
      }, true);
      showToast('Data pembelian klien berhasil diperbarui.');
    },
    [commitDbUpdate, showToast]
  );

  const handleDeleteB2bOrder = useCallback(
    (companyId: number, orderId: number) => {
      commitDbUpdate((prev) => {
        const company = prev.b2bCompanies.find((c) => c.id === companyId);
        if (!company) return prev;
        const nextOrders = (company.orders || []).filter((o) => o.id !== orderId);
        const nextCompletedCount = nextOrders.filter((o) => isCompletedPaidOrder(o)).length;
        const nextTierInfo = getB2bLoyaltyTier(nextCompletedCount, prev.loyaltyConfig);
        return {
          ...prev,
          b2bCompanies: prev.b2bCompanies.map((c) =>
            c.id === companyId
              ? {
                  ...c,
                  orders: nextOrders,
                  completedPurchaseCount: nextCompletedCount,
                  loyaltyTier: nextTierInfo.tier,
                  loyaltyDiscountPercent: nextTierInfo.discountPercent,
                }
              : c
          ),
        };
      }, true);
      showToast('Transaksi pembelian dihapus dari daftar klien.');
    },
    [commitDbUpdate, showToast]
  );

  const handleUpdateStoreOrder = useCallback(
    async (orderNumber: string, patch: Partial<StoreOrder>) => {
      const res = await apiClient.updateAdminOrder(orderNumber, patch);
      if (res?.db) {
        setDb(res.db);
        saveCrmDb(res.db);
      }
      showToast(`Pesanan portal ${orderNumber} berhasil diperbarui.`);
    },
    [showToast]
  );

  const handleApplyCompanyDiscount = useCallback(
    (
      companyId: number,
      payload: {
        discountPercent: number;
        discountFixedIdr: number;
        discountCode: string;
        discountNote: string;
        discountedValueIdr: number;
      }
    ) => {
      commitDbUpdate((prev) => ({
        ...prev,
        b2bCompanies: prev.b2bCompanies.map((c) =>
          c.id === companyId
            ? {
                ...c,
                discountPercent: payload.discountPercent,
                discountFixedIdr: payload.discountFixedIdr,
                discountCode: payload.discountCode,
                discountNote: payload.discountNote,
                discountedValueIdr: payload.discountedValueIdr,
              }
            : c
        ),
      }), true);
    },
    [commitDbUpdate]
  );

  const handleClearCompanyDiscount = useCallback(
    (companyId: number) => {
      commitDbUpdate((prev) => ({
        ...prev,
        b2bCompanies: prev.b2bCompanies.map((c) =>
          c.id === companyId
            ? {
                ...c,
                discountPercent: 0,
                discountFixedIdr: 0,
                discountCode: '',
                discountNote: '',
                discountedValueIdr: c.estimatedValueIdr,
              }
            : c
        ),
      }), true);
    },
    [commitDbUpdate]
  );

  // Catalog Management Handlers
  const handleSaveProduct = useCallback(
    (payload: ProductEditorPayload) => {
      commitDbUpdate((prev) => {
        if (payload.id !== undefined) {
          return {
            ...prev,
            products: prev.products.map((p) =>
              p.id === payload.id
                ? {
                    ...p,
                    sku: payload.sku,
                    name: payload.name,
                    modelName: payload.sku,
                    officialTitle: payload.name,
                    category: payload.category,
                    flavor: payload.flavor,
                    description: payload.description,
                    price: payload.price,
                    stock: payload.stock,
                    promoDiscount: payload.promoDiscount,
                    promoLabel: payload.promoLabel,
                    image: payload.image,
                    isFeatured: payload.isFeatured,
                  }
                : p
            ),
          };
        }
        const nextId = prev.products.reduce((m, p) => Math.max(m, p.id), 0) + 1;
        const newProduct: StoreProduct = {
          id: nextId,
          sku: payload.sku,
          modelName: payload.sku,
          officialTitle: payload.name,
          name: payload.name,
          category: payload.category,
          flavor: payload.flavor,
          description: payload.description,
          price: payload.price,
          stock: payload.stock,
          isFeatured: payload.isFeatured,
          totalSold: 0,
          promoDiscount: payload.promoDiscount,
          promoLabel: payload.promoLabel,
          image: payload.image,
        };
        return {
          ...prev,
          products: [newProduct, ...prev.products],
        };
      }, true);
      showToast(payload.id !== undefined ? 'Produk furnitur diperbarui.' : 'Produk furnitur baru ditambahkan.');
    },
    [commitDbUpdate, showToast]
  );

  const handleAdjustProductStock = useCallback(
    (productId: number, delta: number) => {
      commitDbUpdate(
        (prev) => ({
          ...prev,
          products: prev.products.map((p) =>
            p.id === productId ? { ...p, stock: Math.max(0, p.stock + delta) } : p
          ),
        }),
        true
      );
    },
    [commitDbUpdate]
  );

  const handleDeleteProduct = useCallback(
    (id: number) => {
      commitDbUpdate((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== id),
      }), true);
      showToast('Produk furnitur dihapus.');
    },
    [commitDbUpdate, showToast]
  );

  const handleSaveSettings = useCallback(
    (nextSettings: CompanySettings) => {
      commitDbUpdate(
        (prev) => ({
          ...prev,
          settings: nextSettings,
        }),
        true
      );
      showToast('Pengaturan perusahaan berhasil disimpan.');
    },
    [commitDbUpdate, showToast]
  );

  const handleResetDemoDatabase = useCallback(async () => {
    setResettingDb(true);
    try {
      const res = await apiClient.resetInternalCrmDb();
      setDb(res.db);
      saveCrmDb(res.db);
      showToast('Database CRM Ruangrupa Living dikembalikan ke data awal.');
    } catch {
      const fresh = resetCrmDb();
      setDb(fresh);
      showToast('Database lokal dikembalikan ke data awal.');
    } finally {
      setResettingDb(false);
    }
  }, [showToast]);

  const isAdmin = authUser?.role === 'admin';
  const isCustomer = authUser?.role === 'customer';

  // Role isolation guard: staff accounts never access Early Warning, Email & Website, or Admin views
  useEffect(() => {
    if (!authUser) return;
    if (authUser.role === 'staff') {
      if (
        activeNav === 'crm:early_warning' ||
        activeNav === 'crm:engagement' ||
        activeNav.startsWith('admin:')
      ) {
        setActiveNav('crm:dashboard');
      }
    }
  }, [authUser, activeNav]);

  const earlyWarningAlertCount = useMemo(() => {
    if (!isAdmin) return 0;
    const customerWarnings = evaluateEarlyWarnings(db);
    const empWarnings = evaluateEmployeeRevenueWarnings(db);
    return (
      empWarnings.belowTargetCount +
      customerWarnings.countsBySeverity.Critical +
      customerWarnings.countsBySeverity.Warning
    );
  }, [db, isAdmin]);

  const sidebarGroups = useMemo<SidebarGroup[]>(() => {
    if (isCustomer) {
      const customerItems: SidebarItem[] = [
        {
          key: 'customer:catalog',
          label: 'Katalog Furnitur',
          renderIcon: () => <Package className="w-4 h-4 shrink-0" />,
        },
        {
          key: 'customer:studio3d',
          label: 'Studio 3D Furnitur',
          renderIcon: () => <Box className="w-4 h-4 shrink-0" />,
        },
        {
          key: 'customer:cart',
          label: 'Keranjang Belanja',
          badge: totalCartQty > 0 ? totalCartQty : undefined,
          renderIcon: () => <ShoppingCart className="w-4 h-4 shrink-0" />,
        },
        {
          key: 'customer:orders',
          label: 'Pesanan Saya',
          renderIcon: () => <ShoppingBag className="w-4 h-4 shrink-0" />,
        },
        {
          key: 'customer:tracking',
          label: 'Auto Tracking',
          renderIcon: () => <Truck className="w-4 h-4 shrink-0" />,
        },
        {
          key: 'customer:promos',
          label: 'Promo & Diskon',
          renderIcon: () => <Tag className="w-4 h-4 shrink-0" />,
        },
        {
          key: 'customer:surveys',
          label: 'Survei Kepuasan',
          renderIcon: () => <MessageSquareHeart className="w-4 h-4 shrink-0" />,
        },
        {
          key: 'customer:complaints',
          label: 'Bantuan & Keluhan',
          renderIcon: () => <LifeBuoy className="w-4 h-4 shrink-0" />,
        },
      ];
      return [{ title: 'Toko Furnitur', items: customerItems }];
    }

    const adminGroup: SidebarItem[] = [
      {
        key: 'admin:sales',
        label: 'Data Penjualan',
        renderIcon: (active) => (
          <CrmSalesIcon className="w-4 h-4 shrink-0" active={active} variant="admin" />
        ),
      },
      {
        key: 'admin:employees',
        label: 'Akun Karyawan',
        renderIcon: (active) => (
          <CrmCustomersIcon className="w-4 h-4 shrink-0" active={active} variant="admin" />
        ),
      },
      {
        key: 'admin:performance',
        label: 'Performa Tim',
        renderIcon: () => <BarChart3 className="w-4 h-4 shrink-0" />,
      },
      {
        key: 'admin:kpi',
        label: 'KPI CRM',
        renderIcon: () => <TrendingUp className="w-4 h-4 shrink-0" />,
      },
      {
        key: 'admin:work_notifs',
        label: 'Notif Pekerjaan',
        badge: overdueSchedulesCount > 0 ? overdueSchedulesCount : undefined,
        renderIcon: (active) => (
          <CrmWorkNotifIcon className="w-4 h-4 shrink-0" active={active} variant="admin" />
        ),
      },
      {
        key: 'admin:feedback',
        label: 'Masukan Anonim',
        renderIcon: () => <MessageSquareText className="w-4 h-4 shrink-0" />,
      },
    ];

    const crmGroup: SidebarItem[] = [
      {
        key: 'crm:dashboard',
        label: 'Dashboard CRM',
        renderIcon: (active) => (
          <CrmB2bIcon className="w-4 h-4 shrink-0" active={active} variant={isAdmin ? 'admin' : 'staff'} />
        ),
      },
      {
        key: 'crm:prospects',
        label: 'Prospek Perusahaan',
        renderIcon: () => <Building2 className="w-4 h-4 shrink-0" />,
      },
      {
        key: 'crm:customers',
        label: 'Klien Resmi',
        renderIcon: () => <CheckCircle2 className="w-4 h-4 shrink-0" />,
      },
      {
        key: 'crm:followups',
        label: 'Jadwal Tim',
        badge: overdueSchedulesCount > 0 ? overdueSchedulesCount : undefined,
        renderIcon: (active) => (
          <CrmScheduleIcon className="w-4 h-4 shrink-0" active={active} variant={isAdmin ? 'admin' : 'staff'} />
        ),
      },
      {
        key: 'crm:analytics',
        label: 'Analitik',
        renderIcon: (active) => (
          <CrmAnalyticsIcon className="w-4 h-4 shrink-0" active={active} variant={isAdmin ? 'admin' : 'staff'} />
        ),
      },
      {
        key: 'crm:packages',
        label: 'Produk Furnitur',
        renderIcon: (active) => (
          <CrmProductsIcon className="w-4 h-4 shrink-0" active={active} variant={isAdmin ? 'admin' : 'staff'} />
        ),
      },
      {
        key: 'crm:studio3d',
        label: 'Studio 3D Furnitur',
        renderIcon: () => <Box className="w-4 h-4 shrink-0" />,
      },
      {
        key: 'crm:settings',
        label: 'Pengaturan',
        renderIcon: (active) => (
          <CrmSettingsIcon className="w-4 h-4 shrink-0" active={active} variant={isAdmin ? 'admin' : 'staff'} />
        ),
      },
    ];

    const kpiGroup: SidebarItem[] = [
      {
        key: 'crm:kpi_dashboard',
        label: 'Dashboard KPI CRM',
        renderIcon: () => <BarChart3 className="w-4 h-4 shrink-0" />,
      },
      {
        key: 'crm:location_trends',
        label: 'Tren Lokasi',
        renderIcon: () => <MapPin className="w-4 h-4 shrink-0" />,
      },
      {
        key: 'crm:loyalty',
        label: 'Loyalitas & Diskon',
        renderIcon: () => <Award className="w-4 h-4 shrink-0" />,
      },
      ...(isAdmin
        ? [
            {
              key: 'crm:engagement' as NavKey,
              label: 'Email & Website',
              renderIcon: () => (
                <div className="relative flex items-center justify-center">
                  <Mail className="w-4 h-4 shrink-0" />
                  <Globe className="w-2.5 h-2.5 -ml-1 mt-1.5 shrink-0 opacity-80" />
                </div>
              ),
            },
            {
              key: 'crm:early_warning' as NavKey,
              label: 'Early Warning',
              badge: earlyWarningAlertCount > 0 ? earlyWarningAlertCount : undefined,
              renderIcon: () => <ShieldAlert className="w-4 h-4 shrink-0" />,
            },
          ]
        : []),
    ];

    if (isAdmin) {
      return [
        { title: 'Eksekutif Admin', items: adminGroup },
        { title: 'KPI & Analitik CRM', items: kpiGroup },
        { title: 'Operasional', items: crmGroup },
      ];
    }
    return [
      { title: 'KPI & Analitik CRM', items: kpiGroup },
      { title: 'Konsultan Internal', items: crmGroup },
    ];
  }, [isAdmin, isCustomer, overdueSchedulesCount, earlyWarningAlertCount, totalCartQty]);

  if (authChecking) {
    return (
      <div className="min-h-dvh w-full flex items-center justify-center p-6">
        <div
          className={`rounded-2xl border ${t.border} ${t.surface} px-6 py-5 shadow-lg flex items-center gap-3`}
        >
          <RefreshCw className="w-5 h-5 animate-spin text-[#9A6B3F]" />
          <p className="text-sm font-extrabold">Memuat...</p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <AuthLoginCard
        t={t}
        darkTheme={darkTheme}
        onToggleDarkTheme={onToggleDarkTheme}
        loginId={loginId}
        loginPassword={loginPassword}
        loginCompanyName={loginCompanyName}
        authBusy={authBusy}
        authError={authError}
        onChangeLoginId={setLoginId}
        onChangeLoginPassword={setLoginPassword}
        onChangeLoginCompanyName={setLoginCompanyName}
        onClearError={() => setAuthError(null)}
        onSubmit={handleLoginSubmit}
        onRegister={handleRegisterSubmit}
      />
    );
  }

  const currentMeta = getSidebarMeta(activeNav);

  return (
    <div className="h-dvh w-full flex overflow-hidden">
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r ${t.border} liquid-glass-sidebar transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <AppSidebar
          t={t}
          darkTheme={darkTheme}
          compact={sidebarCollapsed}
          authUser={authUser}
          isAdmin={isAdmin}
          isCustomer={isCustomer}
          activeNav={activeNav}
          sidebarGroups={sidebarGroups}
          onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
          onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
          onSelectNav={setActiveNav}
          onOpenFeedbackModal={() => setFeedbackModalOpen(true)}
          onOpenLogoutModal={openLogoutModal}
        />
      </aside>

      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className={`relative z-10 w-72 max-w-[82vw] h-full border-r ${t.border} liquid-glass-sidebar shadow-2xl`}>
            <AppSidebar
              t={t}
              darkTheme={darkTheme}
              compact={false}
              authUser={authUser}
              isAdmin={isAdmin}
              isCustomer={isCustomer}
              activeNav={activeNav}
              sidebarGroups={sidebarGroups}
              onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
              onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
              onSelectNav={setActiveNav}
              onOpenFeedbackModal={() => setFeedbackModalOpen(true)}
              onOpenLogoutModal={openLogoutModal}
            />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header
          className={`h-16 shrink-0 border-b ${t.border} liquid-glass-header px-4 lg:px-6 flex items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className={`lg:hidden p-2 rounded-xl border ${t.border} ${t.surfaceVar} shrink-0`}
              aria-label="Buka Menu Sidebar"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                  {currentMeta.title}
                </h1>
                {dbLoading && (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#9A6B3F] shrink-0" />
                )}
              </div>
              <p className={`text-[11px] truncate hidden sm:block ${t.textSec}`}>
                Ruangrupa Living · {currentMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isCustomer && (
              <button
                type="button"
                onClick={() => setActiveNav('customer:cart')}
                className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  activeNav === 'customer:cart'
                    ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                    : `${t.border} ${t.surfaceVar} hover:border-[#9A6B3F]`
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Keranjang</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${
                    activeNav === 'customer:cart'
                      ? 'bg-[#FAF8F4]/25 text-[#FAF8F4]'
                      : 'bg-[#9A6B3F]/15 text-[#9A6B3F] dark:text-[#D6AE80]'
                  }`}
                >
                  {totalCartQty}
                </span>
              </button>
            )}

            {isAdmin && overdueSchedulesCount > 0 && activeNav !== 'admin:work_notifs' && (
              <button
                type="button"
                onClick={() => setActiveNav('admin:work_notifs')}
                className="px-2.5 py-1.5 rounded-xl border border-red-600/35 bg-red-500/10 text-red-700 dark:text-red-300 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <CrmWorkNotifIcon className="w-3.5 h-3.5" variant="admin" />
                <span className="font-mono tabular-nums">{overdueSchedulesCount}</span>
                <span className="hidden sm:inline">Terlambat</span>
              </button>
            )}

            {!isAdmin && !isCustomer && (
              <button
                type="button"
                onClick={() => setFeedbackModalOpen(true)}
                className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0`}
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#9A6B3F]" />
                <span className="hidden sm:inline">Masukan Anonim</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleDarkTheme}
              className={`p-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] transition-colors shrink-0`}
              aria-label={darkTheme ? 'Ubah ke Tema Cream' : 'Ubah ke Tema Gelap'}
              title={darkTheme ? 'Tema Cream (Terang)' : 'Tema Espresso (Gelap)'}
            >
              {darkTheme ? (
                <Sun className="w-4 h-4 text-[#D6AE80]" />
              ) : (
                <Moon className="w-4 h-4 text-[#6E685F]" />
              )}
            </button>

            <div ref={accountMenuRef} className="relative flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className={`px-2 py-1 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] transition-colors flex items-center gap-2 max-w-[180px]`}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                title="Informasi Akun & Sesi"
              >
                <GlinAvatar
                  name={authUser.fullName}
                  variant={isAdmin ? 'glow' : 'matte'}
                  size="sm"
                />
                <span className="hidden md:block text-left min-w-0">
                  <span className="block text-[11px] font-extrabold leading-tight truncate">
                    {authUser.fullName}
                  </span>
                  <span className={`block text-[9px] leading-tight truncate ${t.textSec}`}>
                    {authUser.identifier} ·{' '}
                    {isAdmin ? 'Admin' : isCustomer ? 'Pelanggan' : 'Staf'}
                  </span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    accountMenuOpen ? 'rotate-180' : ''
                  } ${t.textSec}`}
                />
              </button>

              <button
                type="button"
                onClick={openLogoutModal}
                title="Log Out Akun"
                className={`px-2.5 py-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-red-500/60 hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Log Out</span>
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className={`absolute right-0 top-[calc(100%+8px)] z-[75] w-64 rounded-2xl border ${t.border} ${t.surface} ${t.text} shadow-2xl p-3 space-y-2.5`}
                >
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-black/10 dark:border-white/10">
                    <GlinAvatar
                      name={authUser.fullName}
                      variant={isAdmin ? 'glow' : 'matte'}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold truncate">{authUser.fullName}</p>
                      <p className={`text-[10px] truncate ${t.textSec}`}>
                        @{authUser.identifier} · {authUser.email}
                      </p>
                      <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#9A6B3F]/15 text-[#9A6B3F] dark:text-[#D6AE80] text-[9px] font-bold">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        {isAdmin
                          ? 'Administrator'
                          : isCustomer
                          ? 'Akun Pelanggan'
                          : authUser.department || 'Konsultan Internal'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    {isCustomer ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setActiveNav('customer:orders');
                          }}
                          className="w-full px-2.5 py-2 rounded-xl text-left font-bold flex items-center gap-2 hover:bg-[#EFEAE0] dark:hover:bg-[#2E2922] transition-colors"
                        >
                          <ShoppingBag className="w-3.5 h-3.5 text-[#9A6B3F]" />
                          Pesanan Saya
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setActiveNav('customer:tracking');
                          }}
                          className="w-full px-2.5 py-2 rounded-xl text-left font-bold flex items-center gap-2 hover:bg-[#EFEAE0] dark:hover:bg-[#2E2922] transition-colors"
                        >
                          <Truck className="w-3.5 h-3.5 text-[#9A6B3F]" />
                          Auto Tracking
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setActiveNav('crm:settings');
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left font-bold flex items-center gap-2 hover:bg-[#EFEAE0] dark:hover:bg-[#2E2922] transition-colors"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-[#9A6B3F]" />
                        Pengaturan Sistem
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={openLogoutModal}
                      className="w-full px-2.5 py-2 rounded-xl text-left font-extrabold text-red-700 dark:text-red-300 bg-red-500/10 hover:bg-red-500/20 flex items-center gap-2 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Log Out Akun
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-y-auto p-4 lg:p-6">
          <div className="max-w-7xl mx-auto space-y-4">
            {isCustomer && (
              <CustomerPortalModule
                t={t}
                darkTheme={darkTheme}
                activeSection={
                  (activeNav.startsWith('customer:')
                    ? activeNav.replace('customer:', '')
                    : 'catalog') as CustomerSectionKey
                }
                selected3dProductId={selected3dProductId}
                onSelect3dProductId={setSelected3dProductId}
                onOpen3D={openCustomer3D}
                capturedUtm={capturedUtm}
                currentUser={authUser}
                cartItems={cartItems}
                onAddToCart={handleAddToCart}
                onUpdateCartQty={handleUpdateCartQty}
                onRemoveCartItem={handleRemoveCartItem}
                onClearCart={handleClearCart}
                onNavigateSection={(sec) => setActiveNav(`customer:${sec}` as NavKey)}
                onShowToast={showToast}
              />
            )}

            {!isCustomer && isAdmin && activeNav.startsWith('admin:') && (
              <AdminDashboard
                t={t}
                adminIdentifier={authUser.identifier}
                db={db}
                onDbUpdated={handleDbSynced}
                onShowToast={showToast}
                activeSection={activeNav.replace('admin:', '') as AdminSectionKey}
                onChangeSection={(sec) => setActiveNav(`admin:${sec}` as NavKey)}
                hideInternalTabs
              />
            )}

            {!isCustomer && activeNav === 'crm:kpi_dashboard' && (
              <CrmKpiDashboardModule
                t={t}
                db={db}
                isAdmin={isAdmin}
                onDbUpdated={handleDbSynced}
                onShowToast={showToast}
              />
            )}
            {!isCustomer && activeNav === 'crm:location_trends' && (
              <CrmLocationTrendsModule t={t} db={db} />
            )}
            {!isCustomer && activeNav === 'crm:loyalty' && (
              <CrmLoyaltyModule
                t={t}
                db={db}
                isAdmin={isAdmin}
                onDbUpdated={handleDbSynced}
                onShowToast={showToast}
              />
            )}
            {!isCustomer && isAdmin && activeNav === 'crm:engagement' && (
              <CrmEngagementModule
                t={t}
                db={db}
                isAdmin={isAdmin}
                onDbUpdated={handleDbSynced}
                onShowToast={showToast}
              />
            )}
            {!isCustomer && isAdmin && activeNav === 'crm:early_warning' && (
              <CrmEarlyWarningModule
                t={t}
                db={db}
                isAdmin={isAdmin}
                onDbUpdated={handleDbSynced}
                onShowToast={showToast}
              />
            )}

            {!isCustomer &&
              (activeNav === 'crm:dashboard' ||
                activeNav === 'crm:prospects' ||
                activeNav === 'crm:customers' ||
                activeNav === 'crm:followups') && (
                <CrmB2bModule
                  t={t}
                  isAdmin={isAdmin}
                  currentStaffId={authUser.identifier}
                  internalStaffUsers={internalStaffUsers}
                  companies={db.b2bCompanies}
                  workSchedules={db.workSchedules}
                  products={db.products}
                  loyaltyConfig={db.loyaltyConfig}
                  b2bDraft={db.b2bDraft}
                  capturedUtm={capturedUtm}
                  onDbUpdated={handleDbSynced}
                  activeSubTab={
                    activeNav === 'crm:prospects'
                      ? 'prospects'
                      : activeNav === 'crm:customers'
                      ? 'customers'
                      : activeNav === 'crm:followups'
                      ? 'followups'
                      : 'dashboard'
                  }
                  onSaveDraft={handleSaveDraft}
                  onAddCompany={handleAddCompany}
                  onUpdateCompany={handleUpdateCompany}
                  onConvertToCustomer={handleConvertToCustomer}
                  onAddActivity={handleAddActivity}
                  onToggleFollowUp={handleToggleFollowUp}
                  onAddWorkSchedule={handleAddWorkSchedule}
                  onToggleWorkSchedule={handleToggleWorkSchedule}
                  onAddB2bOrder={handleAddB2bOrder}
                  onUpdateB2bOrder={handleUpdateB2bOrder}
                  onDeleteB2bOrder={handleDeleteB2bOrder}
                  storeOrders={db.orders}
                  onUpdateStoreOrder={handleUpdateStoreOrder}
                  onApplyCompanyDiscount={handleApplyCompanyDiscount}
                  onClearCompanyDiscount={handleClearCompanyDiscount}
                  onShowToast={showToast}
                />
              )}

            {!isCustomer && activeNav === 'crm:analytics' && (
              <InternalAnalyticsDashboard
                t={t}
                userRole={authUser.role === 'admin' ? 'admin' : 'staff'}
                currentStaffId={authUser.identifier}
                db={db}
                onShowToast={showToast}
              />
            )}

            {!isCustomer && activeNav === 'crm:packages' && (
              <CatalogManagerSection
                t={t}
                products={db.products}
                onSaveProduct={handleSaveProduct}
                onAdjustStock={handleAdjustProductStock}
                onDeleteProduct={handleDeleteProduct}
                onOpen3D={openInternal3D}
                onShowToast={showToast}
              />
            )}

            {!isCustomer && activeNav === 'crm:studio3d' && (
              <Furniture3DStudio
                t={t}
                darkTheme={darkTheme}
                products={db.products}
                initialProductId={selected3dProductId}
                onSelectProductId={setSelected3dProductId}
                showToast={showToast}
              />
            )}

            {!isCustomer && activeNav === 'crm:settings' && (
              <WorkspaceSettingsSection
                t={t}
                darkTheme={darkTheme}
                settings={db.settings}
                glassConfig={glassConfig}
                resettingDb={resettingDb}
                onToggleDarkTheme={onToggleDarkTheme}
                onUpdateGlassConfig={onUpdateGlassConfig}
                onResetGlassConfig={onResetGlassConfig}
                onSaveSettings={handleSaveSettings}
                onResetDatabase={handleResetDemoDatabase}
              />
            )}
          </div>
        </main>
      </div>

      {logoutModalOpen && (
        <LogoutConfirmModal
          t={t}
          authUser={authUser}
          isAdmin={isAdmin}
          isCustomer={isCustomer}
          logoutAllDevices={logoutAllDevices}
          loggingOut={loggingOut}
          onChangeAllDevices={setLogoutAllDevices}
          onClose={() => !loggingOut && setLogoutModalOpen(false)}
          onConfirm={handleLogout}
        />
      )}

      <AnonymousFeedbackModal
        t={t}
        isOpen={feedbackModalOpen}
        onClose={() => setFeedbackModalOpen(false)}
        onSubmitted={() => showToast('Masukan anonim berhasil dikirim ke Admin.')}
      />

      {toastMsg && (
        <div className="fixed bottom-4 right-4 z-[95] max-w-sm rounded-xl border border-[#9A6B3F]/45 bg-[#2B2620] text-[#FAF8F4] px-4 py-2.5 shadow-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#C59B6D] shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
