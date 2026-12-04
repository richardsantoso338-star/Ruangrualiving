import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Box,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Eye,
  Heart,
  LifeBuoy,
  Mail,
  MapPin,
  MessageSquareHeart,
  Minus,
  Navigation,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  AuthSessionUser,
  CustomerPortalResponse,
  JAKARTA_AREAS,
  StoreProduct,
  ThemeTokens,
  UtmParams,
  normalizeJakartaCity,
} from '../types/crm';
import { formatIdr, getEffectivePrice, getLoyaltyTierDisplayLabel } from '../data/seedData';
import { apiClient } from '../utils/apiClient';
import Furniture3DStudio from './Furniture3DStudio';
import { GlinCard } from './GlinUiPrimitives';

export type CustomerSectionKey =
  | 'catalog'
  | 'studio3d'
  | 'cart'
  | 'orders'
  | 'tracking'
  | 'promos'
  | 'surveys'
  | 'complaints';

export interface CartItem {
  productId: number;
  qty: number;
}

type SortOption = 'unggulan' | 'terlaris' | 'harga_asc' | 'harga_desc';

interface CustomerPortalModuleProps {
  t: ThemeTokens;
  darkTheme: boolean;
  activeSection: CustomerSectionKey;
  selected3dProductId: number;
  onSelect3dProductId: (productId: number) => void;
  onOpen3D: (productId: number) => void;
  capturedUtm: UtmParams | null;
  currentUser?: AuthSessionUser | null;
  cartItems: CartItem[];
  onAddToCart: (product: StoreProduct, qty?: number) => void;
  onUpdateCartQty: (productId: number, qty: number) => void;
  onRemoveCartItem: (productId: number) => void;
  onClearCart: () => void;
  onNavigateSection: (sec: CustomerSectionKey) => void;
  onShowToast: (msg: string) => void;
}

const PAYMENT_METHODS = [
  'Transfer Bank BCA / Mandiri',
  'QRIS Instan',
  'Kartu Kredit / Debit',
  'Bayar di Showroom / COD',
] as const;

export default function CustomerPortalModule({
  t,
  darkTheme,
  activeSection,
  selected3dProductId,
  onSelect3dProductId,
  onOpen3D,
  capturedUtm,
  currentUser,
  cartItems,
  onAddToCart,
  onUpdateCartQty,
  onRemoveCartItem,
  onClearCart,
  onNavigateSection,
  onShowToast,
}: CustomerPortalModuleProps) {
  const [portal, setPortal] = useState<CustomerPortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Catalog filters, sorting & modal
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('unggulan');
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [viewedProduct, setViewedProduct] = useState<StoreProduct | null>(null);
  const [detailQty, setDetailQty] = useState(20);
  const [copiedPromoCode, setCopiedPromoCode] = useState<string | null>(null);

  // Cart & Checkout state
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [checkoutName, setCheckoutName] = useState(currentUser?.fullName || '');
  const [checkoutCompanyName, setCheckoutCompanyName] = useState(currentUser?.companyName || '');
  const [checkoutEmail, setCheckoutEmail] = useState(currentUser?.email || '');
  const [checkoutPhone, setCheckoutPhone] = useState(currentUser?.phone || '');
  const [checkoutAddress, setCheckoutAddress] = useState('');
  const [checkoutCity, setCheckoutCity] = useState('Jakarta Selatan');
  const [checkoutMethod, setCheckoutMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [payingOrderNum, setPayingOrderNum] = useState<string | null>(null);

  // Survey state
  const [csatScore, setCsatScore] = useState(5);
  const [npsScore, setNpsScore] = useState(9);
  const [cesScore, setCesScore] = useState(5);
  const [surveyComment, setSurveyComment] = useState('');
  const [submittingSurvey, setSubmittingSurvey] = useState(false);

  // Complaint state
  const [complaintCategory, setComplaintCategory] = useState('Kualitas & Kondisi Furnitur');
  const [complaintDescription, setComplaintDescription] = useState('');
  const [submittingComplaint, setSubmittingComplaint] = useState(false);

  // Auto Tracking state (Customer-only feature)
  const [selectedTrackingOrderNo, setSelectedTrackingOrderNo] = useState<string>('');
  const [trackingSearch, setTrackingSearch] = useState<string>('');
  const [trackingFilter, setTrackingFilter] = useState<'ALL' | 'ACTIVE' | 'UNPAID' | 'DONE'>('ALL');
  const [autoTrackingEnabled, setAutoTrackingEnabled] = useState<boolean>(true);
  const [trackingCountdown, setTrackingCountdown] = useState<number>(8);
  const [trackingSyncing, setTrackingSyncing] = useState<boolean>(false);
  const [advancingOrderNo, setAdvancingOrderNo] = useState<string | null>(null);
  const [lastTrackingSyncLabel, setLastTrackingSyncLabel] = useState<string>('');

  useEffect(() => {
    if (currentUser) {
      setCheckoutName((prev) => prev || currentUser.fullName || '');
      setCheckoutCompanyName((prev) => prev || currentUser.companyName || '');
      setCheckoutEmail((prev) => prev || currentUser.email || '');
      setCheckoutPhone((prev) => prev || currentUser.phone || '');
    }
  }, [currentUser]);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await apiClient.getCustomerPortal();
      setPortal(data);
      setWishlistIds(data.myWishlistProductIds || []);
      if (data.loyaltySummary?.companyName) {
        setCheckoutCompanyName((prev) => prev || data.loyaltySummary?.companyName || '');
      }
      if (data.myOrders?.length) {
        setSelectedTrackingOrderNo((prev) => {
          if (prev && data.myOrders.some((o) => o.orderNumber === prev)) return prev;
          const active = data.myOrders.find(
            (o) =>
              o.paymentStatus !== 'Dibatalkan' &&
              (typeof o.trackingStageIndex === 'number' ? o.trackingStageIndex < 4 : true)
          );
          return (active || data.myOrders[0]).orderNumber;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat menu pelanggan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const syncTrackingNow = useCallback(async (autoAdvanceSelected = false) => {
    setTrackingSyncing(true);
    try {
      if (autoAdvanceSelected && selectedTrackingOrderNo) {
        const current = portal?.myOrders?.find((o) => o.orderNumber === selectedTrackingOrderNo);
        const canAdvance =
          current &&
          current.paymentStatus !== 'Menunggu Pembayaran' &&
          current.paymentStatus !== 'Dibatalkan' &&
          (current.trackingStageIndex ?? 1) < 4;
        if (canAdvance) {
          await apiClient.advanceCustomerOrderTracking(selectedTrackingOrderNo);
        }
      }
      const res = await apiClient.getCustomerTracking();
      setPortal((prev) => (prev ? { ...prev, myOrders: res.orders } : prev));
      const now = new Date(res.serverTimeMs || Date.now());
      setLastTrackingSyncLabel(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      );
      setTrackingCountdown(8);
    } catch {
      // Non-blocking auto sync error
    } finally {
      setTrackingSyncing(false);
    }
  }, [portal?.myOrders, selectedTrackingOrderNo]);

  useEffect(() => {
    if (activeSection !== 'tracking') return;
    syncTrackingNow(false);
  }, [activeSection]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeSection !== 'tracking' || !autoTrackingEnabled) return;
    const timer = window.setInterval(() => {
      setTrackingCountdown((prev) => {
        if (prev <= 1) {
          syncTrackingNow(true);
          return 8;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeSection, autoTrackingEnabled, syncTrackingNow]);

  const handleAdvanceOrderTracking = async (orderNumber: string) => {
    setAdvancingOrderNo(orderNumber);
    try {
      const res = await apiClient.advanceCustomerOrderTracking(orderNumber);
      setPortal((prev) =>
        prev
          ? {
              ...prev,
              myOrders: (prev.myOrders || []).map((o) =>
                o.orderNumber === orderNumber ? res.order : o
              ),
            }
          : prev
      );
      const now = new Date(res.serverTimeMs || Date.now());
      setLastTrackingSyncLabel(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      );
      onShowToast(`Status pengiriman ${orderNumber} diperbarui: ${res.order.orderStatus}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal memperbarui status tracking.');
    } finally {
      setAdvancingOrderNo(null);
    }
  };

  const categories = useMemo(() => {
    const products = portal?.products || [];
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return ['ALL', ...Array.from(set)];
  }, [portal?.products]);

  const filteredProducts = useMemo(() => {
    const products = portal?.products || [];
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.modelName || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.flavor.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });

    const sorted = list.slice();
    if (sortBy === 'terlaris') {
      sorted.sort((a, b) => (b.totalSold || 0) - (a.totalSold || 0));
    } else if (sortBy === 'harga_asc') {
      sorted.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    } else if (sortBy === 'harga_desc') {
      sorted.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    } else {
      sorted.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.id - b.id);
    }
    return sorted;
  }, [portal?.products, searchQuery, selectedCategory, sortBy]);

  const totalCartUnits = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.qty, 0),
    [cartItems]
  );

  const enrichedCart = useMemo(() => {
    const products = portal?.products || [];
    return cartItems
      .map((line) => {
        const product = products.find((p) => p.id === line.productId);
        if (!product) return null;
        return {
          ...line,
          product,
          catalogUnitPrice: getEffectivePrice(product),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [cartItems, portal?.products]);

  const activeAppliedPromo = useMemo(() => {
    if (!appliedPromoCode) return null;
    return (
      (portal?.promos || []).find(
        (p) => p.isActive && p.code.toUpperCase() === appliedPromoCode.toUpperCase()
      ) || null
    );
  }, [appliedPromoCode, portal?.promos]);

  const cartSummary = useMemo(() => {
    const promoCodePct = activeAppliedPromo
      ? Math.min(80, Math.max(0, Number(activeAppliedPromo.discountPercent) || 0))
      : 0;
    const loyaltyPct = Math.min(
      50,
      Math.max(0, Number(portal?.loyaltySummary?.discountPercent) || 0)
    );

    let grossBeforeDiscount = 0;
    let catalogSubtotal = 0;
    let finalItemsSubtotal = 0;
    let loyaltySavingsTotal = 0;
    let promoSavingsTotal = 0;

    for (const line of enrichedCart) {
      const itemCatalogPct = Math.min(
        80,
        Math.max(0, Number(line.product.promoDiscount) || 0)
      );
      const catalogUnit =
        itemCatalogPct > 0
          ? Math.round(line.product.price * (1 - itemCatalogPct / 100))
          : line.product.price;
      const effectivePct = Math.max(itemCatalogPct, promoCodePct, loyaltyPct);
      const finalUnit =
        effectivePct > 0
          ? Math.round(line.product.price * (1 - effectivePct / 100))
          : line.product.price;

      const lineCatalogTotal = catalogUnit * line.qty;
      const lineFinalTotal = finalUnit * line.qty;
      const lineExtraSaving = Math.max(0, lineCatalogTotal - lineFinalTotal);

      if (lineExtraSaving > 0) {
        if (loyaltyPct >= promoCodePct) {
          loyaltySavingsTotal += lineExtraSaving;
        } else {
          promoSavingsTotal += lineExtraSaving;
        }
      }

      grossBeforeDiscount += line.product.price * line.qty;
      catalogSubtotal += lineCatalogTotal;
      finalItemsSubtotal += lineFinalTotal;
    }

    const extraPromoDiscount = promoSavingsTotal;
    const totalDiscountSaved = Math.max(0, grossBeforeDiscount - finalItemsSubtotal);
    const isFreeShipping =
      enrichedCart.length === 0 ||
      finalItemsSubtotal >= 3000000 ||
      checkoutCity.toLowerCase().includes('ambil') ||
      checkoutMethod.toLowerCase().includes('showroom');
    const shippingFee = isFreeShipping ? 0 : 75000;
    const totalAmount = enrichedCart.length > 0 ? finalItemsSubtotal + shippingFee : 0;

    return {
      grossBeforeDiscount,
      catalogSubtotal,
      finalItemsSubtotal,
      loyaltyPct,
      loyaltySavingsTotal,
      extraPromoDiscount,
      totalDiscountSaved,
      shippingFee,
      totalAmount,
      freeShippingThresholdRemaining: Math.max(0, 3000000 - finalItemsSubtotal),
    };
  }, [enrichedCart, activeAppliedPromo, portal?.loyaltySummary?.discountPercent, checkoutCity, checkoutMethod]);

  const handleViewProduct = async (product: StoreProduct) => {
    setViewedProduct(product);
    setDetailQty(20);
    try {
      await apiClient.recordCustomerEvent({
        eventType: 'product_view',
        productId: product.id,
        utm_source: capturedUtm?.utm_source,
        utm_medium: capturedUtm?.utm_medium,
        utm_campaign: capturedUtm?.utm_campaign,
      });
    } catch {
      // Non-blocking analytics capture
    }
  };

  const handleAddProductToCart = async (product: StoreProduct, qty = 20, goToCart = false) => {
    if (product.stock < 20) {
      onShowToast(
        product.stock <= 0
          ? `Stok ${product.name} sedang habis.`
          : `Stok ${product.name} kurang dari minimal pembelian 20 unit (MOQ 20).`
      );
      return;
    }
    onAddToCart(product, qty);
    if (goToCart) {
      setViewedProduct(null);
      onNavigateSection('cart');
    }
    try {
      await apiClient.recordCustomerEvent({
        eventType: 'cart_add',
        productId: product.id,
        utm_source: capturedUtm?.utm_source,
        utm_medium: capturedUtm?.utm_medium,
        utm_campaign: capturedUtm?.utm_campaign,
      });
    } catch {
      // Non-blocking analytics capture
    }
  };

  const handleToggleWishlist = async (product: StoreProduct) => {
    const alreadySaved = wishlistIds.includes(product.id);
    if (alreadySaved) {
      setWishlistIds((prev) => prev.filter((id) => id !== product.id));
      onShowToast(`${product.name} dihapus dari daftar simpan.`);
      return;
    }
    setWishlistIds((prev) => [...prev, product.id]);
    onShowToast(`${product.name} disimpan ke wishlist Anda.`);
    try {
      await apiClient.recordCustomerEvent({
        eventType: 'wishlist_add',
        productId: product.id,
        utm_source: capturedUtm?.utm_source,
        utm_medium: capturedUtm?.utm_medium,
        utm_campaign: capturedUtm?.utm_campaign,
      });
    } catch {
      // Non-blocking
    }
  };

  const handlePromoClick = async (promoId: number, code: string) => {
    setCopiedPromoCode(code);
    setPromoInput(code);
    setAppliedPromoCode(code);
    onShowToast(`Kode promo ${code} diterapkan ke keranjang belanja.`);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
    } catch {
      // Clipboard fallback ignored
    }
    try {
      await apiClient.recordCustomerEvent({
        eventType: 'promo_click',
        promoId,
        utm_source: capturedUtm?.utm_source,
        utm_medium: capturedUtm?.utm_medium,
        utm_campaign: capturedUtm?.utm_campaign,
      });
    } catch {
      // Non-blocking
    }
  };

  const handleApplyPromoInput = () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromoCode('');
      return;
    }
    const found = (portal?.promos || []).find(
      (p) => p.isActive && p.code.toUpperCase() === code
    );
    if (!found) {
      onShowToast(`Kode promo "${code}" tidak ditemukan atau sudah tidak aktif.`);
      return;
    }
    setAppliedPromoCode(found.code);
    onShowToast(`Kode promo ${found.code} (-${found.discountPercent}%) aktif.`);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enrichedCart.length === 0) {
      onShowToast('Keranjang belanja masih kosong.');
      return;
    }
    if (enrichedCart.some((line) => line.qty < 20)) {
      onShowToast('Minimal pembelian setiap produk adalah 20 unit (MOQ 20).');
      return;
    }
    if (
      !checkoutName.trim() ||
      !checkoutCompanyName.trim() ||
      !checkoutPhone.trim() ||
      checkoutAddress.trim().length < 5
    ) {
      onShowToast('Lengkapi nama penerima, nama perusahaan, nomor WhatsApp, dan alamat pengiriman.');
      return;
    }
    const validJakartaCity = normalizeJakartaCity(checkoutCity);
    if (!validJakartaCity) {
      onShowToast('Pengiriman hanya melayani wilayah DKI Jakarta (Jakbar, Jaksel, Jakpus, Jaktim, Jakut, Kep. Seribu).');
      return;
    }

    setSubmittingOrder(true);
    try {
      const res = await apiClient.createCustomerOrder({
        items: enrichedCart.map((line) => ({
          productId: line.productId,
          qty: line.qty,
        })),
        customerName: checkoutName.trim(),
        companyName: checkoutCompanyName.trim(),
        customerEmail: checkoutEmail.trim() || currentUser?.email || 'pelanggan.ruangrupa@gmail.com',
        customerPhone: checkoutPhone.trim(),
        address: checkoutAddress.trim(),
        city: validJakartaCity,
        notes: checkoutNotes.trim(),
        paymentMethod: checkoutMethod,
        promoCode: activeAppliedPromo?.code || undefined,
      });

      setPortal((prev) =>
        prev
          ? {
              ...prev,
              products: res.products || prev.products,
              myOrders: [res.order, ...(prev.myOrders || [])],
              loyaltySummary: res.loyaltySummary || prev.loyaltySummary,
            }
          : prev
      );
      onClearCart();
      setAppliedPromoCode('');
      setPromoInput('');
      setCheckoutNotes('');
      onShowToast(`Pesanan ${res.order.orderNumber} berhasil dibuat!`);
      onNavigateSection('orders');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal membuat pesanan.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handlePayOrder = async (orderNumber: string) => {
    setPayingOrderNum(orderNumber);
    try {
      const res = await apiClient.payCustomerOrder(orderNumber);
      setPortal((prev) =>
        prev
          ? {
              ...prev,
              myOrders: (prev.myOrders || []).map((o) =>
                o.orderNumber === orderNumber ? res.order : o
              ),
              loyaltySummary: res.loyaltySummary || prev.loyaltySummary,
            }
          : prev
      );
      onShowToast(`Pembayaran pesanan ${orderNumber} berhasil dikonfirmasi Lunas.`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal mengonfirmasi pembayaran.');
    } finally {
      setPayingOrderNum(null);
    }
  };

  const handleSubmitSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingSurvey(true);
    try {
      const res = await apiClient.submitCustomerSurvey({
        csatScore,
        npsScore,
        cesScore,
        comment: surveyComment.trim(),
      });
      setPortal((prev) =>
        prev ? { ...prev, mySurveys: [res.record, ...prev.mySurveys] } : prev
      );
      setSurveyComment('');
      onShowToast('Terima kasih! Penilaian kepuasan Anda telah tersimpan.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal mengirim survei.');
    } finally {
      setSubmittingSurvey(false);
    }
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (complaintDescription.trim().length < 5) {
      onShowToast('Tuliskan detail pertanyaan atau keluhan minimal 5 karakter.');
      return;
    }
    setSubmittingComplaint(true);
    try {
      const res = await apiClient.submitCustomerComplaint({
        category: complaintCategory,
        description: complaintDescription.trim(),
      });
      setPortal((prev) =>
        prev ? { ...prev, myComplaints: [res.record, ...prev.myComplaints] } : prev
      );
      setComplaintDescription('');
      onShowToast(`Tiket layanan ${res.record.ticketCode} berhasil dikirim.`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal mengirim tiket keluhan.');
    } finally {
      setSubmittingComplaint(false);
    }
  };

  if (loading && !portal) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs">
        <RefreshCw className="w-4 h-4 animate-spin text-[#9A6B3F]" />
        <span className={t.textSec}>Memuat katalog furnitur Ruangrupa Living...</span>
      </div>
    );
  }

  if (errorMsg && !portal) {
    return (
      <GlinCard variant="liquid" t={t} className="p-6 text-center space-y-3">
        <p className="text-sm font-bold text-red-700 dark:text-red-300">{errorMsg}</p>
        <button
          type="button"
          onClick={loadPortal}
          className="px-4 py-2 rounded-xl bg-[#9A6B3F] text-[#FAF8F4] text-xs font-bold"
        >
          Coba Lagi
        </button>
      </GlinCard>
    );
  }

  const loyalty = portal?.loyaltySummary;
  const displayTier = getLoyaltyTierDisplayLabel(loyalty?.tier || 'Reguler');
  const nextMilestoneMin =
    loyalty?.tier === 'Gold'
      ? 15
      : loyalty?.tier === 'Silver'
      ? 15
      : loyalty?.tier === 'Copper'
      ? 7
      : 3;
  const loyaltyProgressPct = Math.min(
    100,
    Math.round(((loyalty?.completedPaidCount || 0) / nextMilestoneMin) * 100)
  );

  return (
    <div className="space-y-4">
      {/* Top Customer Loyalty Banner */}
      {loyalty && activeSection !== 'studio3d' && (
        <GlinCard
          variant="liquid"
          t={t}
          className="p-4 border-[#9A6B3F]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-3">
            <div
              className={`p-2.5 rounded-xl border ${
                loyalty.tier === 'Gold'
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300'
                  : loyalty.tier === 'Silver'
                  ? 'bg-slate-400/20 border-slate-400/40 text-slate-700 dark:text-slate-200'
                  : loyalty.tier === 'Copper'
                  ? 'bg-[#C59B6D]/25 border-[#9A6B3F]/50 text-[#9A6B3F] dark:text-[#E8DACA]'
                  : `${t.surfaceVar} ${t.border} ${t.primary}`
              }`}
            >
              {loyalty.tier === 'Gold' ? (
                <Crown className="w-5 h-5" />
              ) : (
                <Award className="w-5 h-5" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold">{loyalty.companyName}</span>
                <span className="px-2 py-0.5 rounded-md bg-[#9A6B3F]/15 text-[#9A6B3F] dark:text-[#D6AE80] text-[10px] font-extrabold">
                  Member {displayTier}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold font-mono ${
                    loyalty.discountPercent > 0
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : `${t.surfaceVar} ${t.textSec}`
                  }`}
                >
                  Diskon Otomatis {loyalty.discountPercent}%
                </span>
              </div>
              <div className={`flex flex-wrap items-center gap-3 text-[11px] ${t.textSec}`}>
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3 h-3 text-[#9A6B3F]" />
                  {loyalty.email}
                </span>
                <span className="font-mono font-semibold">
                  {loyalty.completedPaidCount} transaksi lunas
                </span>
                <span>Min. Order 20 unit per produk</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:min-w-[290px]">
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className={t.textSec}>
                  {loyalty.nextTierDisplay
                    ? `Menuju ${loyalty.nextTierDisplay} (${
                        loyalty.nextTier === 'Gold'
                          ? '15%'
                          : loyalty.nextTier === 'Silver'
                          ? '7%'
                          : '3%'
                      })`
                    : 'Level Tertinggi Aktif (Gold 15%)'}
                </span>
                <span className="font-mono font-bold">
                  {loyalty.nextTierDisplay
                    ? `-${loyalty.purchasesNeededForNextTier} transaksi`
                    : 'MAX'}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#9A6B3F] transition-all duration-300"
                  style={{ width: `${loyaltyProgressPct}%` }}
                />
              </div>
            </div>
          </div>
        </GlinCard>
      )}

      {/* 1. FURNITURE CATALOG */}
      {activeSection === 'catalog' && (
        <div className="space-y-4">
          {/* Curated Living Room Hero Banner */}
          <GlinCard
            variant="liquid"
            spotlight
            t={t}
            className="overflow-hidden grid grid-cols-1 lg:grid-cols-12"
          >
            <div className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${t.border} ${t.surfaceVar} text-[10px] font-bold uppercase tracking-wider ${t.primary}`}
                >
                  <Sparkles className="w-3 h-3" />
                  Koleksi Signature Ruangrupa Living
                </span>
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
                  Desain Furnitur Hangat, Modular, &amp; Siap Kirim
                </h2>
                <p className={`text-xs leading-relaxed ${t.textSec} max-w-xl`}>
                  Pilih 7 seri furnitur pilihan untuk ruang tamu, ruang kerja, hingga kamar tidur.
                  Nikmati gratis ongkir Jabodetabek untuk pembelanjaan mulai Rp 3.000.000.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpen3D(portal?.products?.[0]?.id || 1)}
                  className="px-4 py-2 rounded-xl bg-[#2B2620] hover:bg-[#3A332B] text-[#FAF8F4] text-xs font-extrabold inline-flex items-center gap-2 shadow-sm"
                >
                  <Box className="w-3.5 h-3.5 text-[#D6AE80]" />
                  Studio 3D Interaktif
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('cart')}
                  className="px-4 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold inline-flex items-center gap-2 shadow-sm"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  Buka Keranjang ({totalCartUnits})
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('promos')}
                  className={`px-3.5 py-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold inline-flex items-center gap-1.5`}
                >
                  <Tag className="w-3.5 h-3.5 text-[#9A6B3F]" />
                  {portal?.promos?.length || 0} Promo Aktif
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('orders')}
                  className={`px-3.5 py-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold inline-flex items-center gap-1.5`}
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-[#9A6B3F]" />
                  Pesanan ({portal?.myOrders?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('tracking')}
                  className={`px-3.5 py-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold inline-flex items-center gap-1.5`}
                >
                  <Truck className="w-3.5 h-3.5 text-[#9A6B3F]" />
                  Auto Tracking
                </button>
              </div>
            </div>
            <div className="lg:col-span-5 relative min-h-[180px] sm:min-h-[210px] overflow-hidden border-t lg:border-t-0 lg:border-l border-[#DDD4C4]/60 dark:border-[#3D352B]/70">
              <img
                src="/assets/furniture/living-hero.webp"
                alt="Inspirasi Interior Ruangrupa Living"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent flex items-end p-4">
                <div className="text-[#FAF8F4]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#E8DACA]">
                    Kurasi Showroom Jakarta &amp; BSD
                  </p>
                  <p className="text-xs font-extrabold">
                    7 Seri Furnitur Utama · Stok Realtime
                  </p>
                </div>
              </div>
            </div>
          </GlinCard>

          {/* Search, Category Filter, Sort & Wishlist */}
          <GlinCard
            variant="glass"
            t={t}
            className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5"
          >
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search
                  className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${t.textSec}`}
                />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama seri, SKU, atau kategori..."
                  className={`w-full pl-9 pr-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                />
              </div>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'ALL' ? 'Semua Kategori' : cat}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              >
                <option value="unggulan">Urutan: Unggulan</option>
                <option value="terlaris">Terlaris</option>
                <option value="harga_asc">Harga Terendah</option>
                <option value="harga_desc">Harga Tertinggi</option>
              </select>
            </div>
            <div className="flex items-center gap-2 text-xs shrink-0">
              <span
                className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surfaceVar} font-semibold flex items-center gap-1.5`}
              >
                <Heart className="w-3.5 h-3.5 text-[#9A6B3F]" />
                <span className="font-mono tabular-nums">{wishlistIds.length}</span> Disimpan
              </span>
            </div>
          </GlinCard>

          {filteredProducts.length === 0 ? (
            <GlinCard variant="liquid" t={t} className="p-8 text-center">
              <Package className={`w-8 h-8 mx-auto mb-2 ${t.textSec}`} />
              <p className="text-xs font-bold">Belum ada produk furnitur yang sesuai filter.</p>
            </GlinCard>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredProducts.map((product) => {
                const effectivePrice = getEffectivePrice(product);
                const isWishlisted = wishlistIds.includes(product.id);
                const inCartQty =
                  cartItems.find((item) => item.productId === product.id)?.qty || 0;
                const outOfStock = product.stock <= 0;

                return (
                  <GlinCard
                    key={product.id}
                    variant="liquid"
                    spotlight
                    interactive
                    t={t}
                    className="overflow-hidden flex flex-col justify-between group"
                  >
                    <div>
                      {/* Product Photo */}
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EFEAE0] dark:bg-[#2E2922]">
                        {product.image ? (
                          <img
                            src={product.image}
                            alt={product.name}
                            loading="lazy"
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Package className={`w-10 h-10 ${t.textSec}`} />
                          </div>
                        )}
                        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
                          <span className="px-2 py-0.5 rounded-lg bg-[#24211D]/80 text-[#FAF8F4] backdrop-blur-xs text-[10px] font-bold">
                            {product.category}
                          </span>
                          <div className="flex items-center gap-1">
                            {product.promoDiscount > 0 && (
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-extrabold font-mono">
                                -{product.promoDiscount}%
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleWishlist(product)}
                              aria-label="Simpan ke Wishlist"
                              className={`p-1.5 rounded-lg backdrop-blur-xs border transition-colors ${
                                isWishlisted
                                  ? 'bg-[#9A6B3F] border-[#FAF8F4]/40 text-white'
                                  : 'bg-[#FAF8F4]/85 dark:bg-[#24201B]/85 border-black/10 text-[#6E685F] dark:text-[#D6AE80]'
                              }`}
                            >
                              <Heart
                                className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-current' : ''}`}
                              />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Product Info */}
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className={`font-mono font-bold ${t.primary}`}>
                            {product.modelName || product.sku} · {product.sku}
                          </span>
                          <span className={t.textSec}>Terjual {product.totalSold || 0}</span>
                        </div>

                        <div>
                          <h3 className="text-sm font-extrabold leading-snug">{product.name}</h3>
                          <p className={`text-[11px] font-semibold mt-0.5 ${t.primary}`}>
                            {product.flavor}
                          </p>
                        </div>

                        <p className={`text-xs leading-relaxed line-clamp-2 ${t.textSec}`}>
                          {product.description}
                        </p>
                      </div>
                    </div>

                    <div className={`px-4 pb-4 pt-3 border-t ${t.border} space-y-2.5`}>
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <p className={`text-[10px] ${t.textSec}`}>Harga Satuan</p>
                          <p className="text-sm font-extrabold font-mono tabular-nums">
                            {formatIdr(effectivePrice)}
                          </p>
                          {product.promoDiscount > 0 && (
                            <p className={`text-[10px] line-through font-mono ${t.textSec}`}>
                              {formatIdr(product.price)}
                            </p>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold font-mono tabular-nums ${
                            outOfStock
                              ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                              : `${t.surfaceVar} ${t.textSec}`
                          }`}
                        >
                          {outOfStock ? 'Stok Habis' : `Stok ${product.stock} · Min. 20`}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={product.stock < 20}
                          onClick={() => handleAddProductToCart(product, inCartQty > 0 ? 1 : 20)}
                          className="flex-1 py-2 px-3 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {inCartQty > 0 ? `+1 Unit (${inCartQty})` : '+ Keranjang (Min. 20)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpen3D(product.id)}
                          title="Lihat Model 3D Interaktif"
                          className={`py-2 px-2.5 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold flex items-center justify-center gap-1`}
                        >
                          <Box className="w-3.5 h-3.5 text-[#9A6B3F]" />
                          3D
                        </button>
                        <button
                          type="button"
                          onClick={() => handleViewProduct(product)}
                          className={`py-2 px-2.5 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold flex items-center justify-center gap-1`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Detail
                        </button>
                      </div>
                    </div>
                  </GlinCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 1B. STUDIO 3D FURNITUR INTERAKTIF */}
      {activeSection === 'studio3d' && (
        <Furniture3DStudio
          t={t}
          darkTheme={darkTheme}
          products={portal?.products || []}
          initialProductId={selected3dProductId}
          onSelectProductId={onSelect3dProductId}
          onAddToCart={(prod, qty) => handleAddProductToCart(prod, qty, false)}
          onOpenCart={() => onNavigateSection('cart')}
          showToast={onShowToast}
        />
      )}

      {/* 2. KERANJANG BELANJA & CHECKOUT */}
      {activeSection === 'cart' && (
        <div className="space-y-4">
          {enrichedCart.length === 0 ? (
            <GlinCard variant="liquid" t={t} className="p-8 text-center space-y-3">
              <ShoppingCart className={`w-10 h-10 mx-auto ${t.textSec}`} />
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold">Keranjang Belanja Masih Kosong</h2>
                <p className={`text-xs ${t.textSec}`}>
                  Jelajahi 7 koleksi furnitur pilihan Ruangrupa Living dan tambahkan ke keranjang.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('catalog')}
                className="px-4 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                Lihat Katalog Furnitur
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </GlinCard>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Cart Line Items + Promo Code */}
              <div className="lg:col-span-7 space-y-3">
                <GlinCard variant="liquid" t={t} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShoppingCart className="w-4 h-4 text-[#9A6B3F]" />
                      <h2 className="text-sm font-extrabold">
                        Keranjang Belanja ({totalCartUnits} unit)
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={onClearCart}
                      className={`px-2.5 py-1 rounded-lg border ${t.border} text-[11px] font-semibold ${t.textSec} hover:text-red-600`}
                    >
                      Kosongkan
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {enrichedCart.map(({ product, qty, catalogUnitPrice }) => (
                      <div
                        key={product.id}
                        className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={product.image || '/assets/furniture/rak-raka.jpg'}
                            alt={product.name}
                            className="w-16 h-16 rounded-xl object-cover border border-black/10 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className={`text-[10px] font-mono font-bold ${t.primary}`}>
                              {product.sku} · {product.category}
                            </p>
                            <h3 className="text-xs font-extrabold truncate">{product.name}</h3>
                            <p className="text-xs font-mono font-bold mt-0.5">
                              {formatIdr(catalogUnitPrice)}
                              {product.promoDiscount > 0 && (
                                <span className={`ml-1.5 text-[10px] line-through ${t.textSec}`}>
                                  {formatIdr(product.price)}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className={`inline-flex items-center rounded-xl border ${t.border} ${t.surface}`}>
                            <button
                              type="button"
                              disabled={qty <= 20}
                              onClick={() => onUpdateCartQty(product.id, Math.max(20, qty - 1))}
                              className="p-1.5 hover:text-[#9A6B3F] disabled:opacity-35"
                              aria-label="Kurangi jumlah"
                              title="Minimal pembelian 20 unit"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={20}
                              max={product.stock}
                              value={qty}
                              onChange={(e) => {
                                const parsed = Math.floor(Number(e.target.value));
                                if (Number.isFinite(parsed) && parsed >= 20) {
                                  onUpdateCartQty(product.id, Math.min(product.stock, parsed));
                                }
                              }}
                              onBlur={(e) => {
                                const parsed = Math.floor(Number(e.target.value) || 20);
                                onUpdateCartQty(
                                  product.id,
                                  Math.min(Math.max(20, product.stock), Math.max(20, parsed))
                                );
                              }}
                              className="w-12 text-center bg-transparent text-xs font-mono font-bold tabular-nums focus:outline-none"
                              aria-label={`Jumlah ${product.name}`}
                            />
                            <button
                              type="button"
                              disabled={qty >= product.stock}
                              onClick={() => onUpdateCartQty(product.id, qty + 1)}
                              className="p-1.5 hover:text-[#9A6B3F] disabled:opacity-40"
                              aria-label="Tambah jumlah"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-right min-w-[96px]">
                            <p className={`text-[10px] ${t.textSec}`}>Subtotal</p>
                            <p className="text-xs font-extrabold font-mono tabular-nums">
                              {formatIdr(catalogUnitPrice * qty)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => onRemoveCartItem(product.id)}
                            className={`p-1.5 rounded-lg border ${t.border} hover:border-red-500/50 hover:text-red-600`}
                            aria-label="Hapus item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </GlinCard>

                {/* Promo Code Card */}
                <GlinCard variant="glass" t={t} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-[#9A6B3F]" />
                      Kode Promo Pelanggan
                    </p>
                    {activeAppliedPromo && (
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold font-mono">
                        {activeAppliedPromo.code} (-{activeAppliedPromo.discountPercent}%)
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      placeholder="Masukkan kode promo (misal dari menu Promo)"
                      className={`flex-1 px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs uppercase font-mono focus:outline-none focus:border-[#9A6B3F]`}
                    />
                    <button
                      type="button"
                      onClick={handleApplyPromoInput}
                      className="px-3.5 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-bold shrink-0"
                    >
                      Terapkan
                    </button>
                  </div>
                  <p className={`text-[10px] ${t.textSec}`}>
                    Kebijakan anti-diskon ganda: sistem otomatis memilih persentase potongan
                    tertinggi antara diskon katalog item atau kode promo Anda.
                  </p>
                </GlinCard>
              </div>

              {/* Checkout Form & Summary */}
              <GlinCard variant="liquid" t={t} className="lg:col-span-5 p-4 space-y-4">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#9A6B3F]" />
                  <div>
                    <h2 className="text-sm font-extrabold">Pengiriman &amp; Pembayaran</h2>
                    <p className={`text-[11px] ${t.textSec}`}>
                      {cartSummary.shippingFee === 0
                        ? 'Gratis ongkir aktif untuk pesanan ini.'
                        : `Tambah ${formatIdr(cartSummary.freeShippingThresholdRemaining)} lagi untuk gratis ongkir.`}
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePlaceOrder} className="space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className={`block text-[11px] font-semibold ${t.textSec} flex items-center gap-1`}>
                      <Building2 className="w-3 h-3 text-[#9A6B3F]" />
                      Nama Perusahaan *
                    </label>
                    <input
                      required
                      value={checkoutCompanyName}
                      onChange={(e) => setCheckoutCompanyName(e.target.value)}
                      placeholder="PT / CV / Nama Perusahaan Anda"
                      className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                        Nama Penerima *
                      </label>
                      <input
                        value={checkoutName}
                        onChange={(e) => setCheckoutName(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                        No. WhatsApp *
                      </label>
                      <input
                        value={checkoutPhone}
                        onChange={(e) => setCheckoutPhone(e.target.value)}
                        placeholder="08xxxxxxxxxx"
                        className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                        Email Resi
                      </label>
                      <input
                        type="email"
                        value={checkoutEmail}
                        onChange={(e) => setCheckoutEmail(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                        Wilayah DKI Jakarta *
                      </label>
                      <select
                        value={checkoutCity}
                        onChange={(e) => setCheckoutCity(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                      >
                        {JAKARTA_AREAS.map((area) => (
                          <option key={area} value={area}>
                            {area}
                          </option>
                        ))}
                      </select>
                      <p className={`text-[10px] ${t.textSec}`}>
                        Khusus wilayah Jakarta (Jakbar, Jaksel, Jakpus, Jaktim, Jakut, Kep. Seribu). Tidak menerima lokasi custom di luar Jakarta.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                      Alamat Pengiriman Lengkap *
                    </label>
                    <textarea
                      rows={2}
                      value={checkoutAddress}
                      onChange={(e) => setCheckoutAddress(e.target.value)}
                      placeholder="Nama jalan, nomor rumah/gedung, patokan..."
                      className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                      Metode Pembayaran
                    </label>
                    <select
                      value={checkoutMethod}
                      onChange={(e) => setCheckoutMethod(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                    >
                      {PAYMENT_METHODS.map((method) => (
                        <option key={method} value={method}>
                          {method}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                      Catatan Pengiriman / Perakitan (Opsional)
                    </label>
                    <input
                      value={checkoutNotes}
                      onChange={(e) => setCheckoutNotes(e.target.value)}
                      placeholder="Misal: kirim akhir pekan atau butuh tim perakitan"
                      className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                    />
                  </div>

                  {/* Pricing Summary */}
                  <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-1.5`}>
                    <div className="flex justify-between text-[11px]">
                      <span className={t.textSec}>Subtotal Katalog</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatIdr(cartSummary.catalogSubtotal)}
                      </span>
                    </div>
                    {cartSummary.loyaltySavingsTotal > 0 && (
                      <div className="flex justify-between text-[11px] text-emerald-700 dark:text-emerald-300">
                        <span>
                          Diskon Member {displayTier} ({cartSummary.loyaltyPct}%)
                        </span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatIdr(cartSummary.loyaltySavingsTotal)}
                        </span>
                      </div>
                    )}
                    {cartSummary.extraPromoDiscount > 0 && (
                      <div className="flex justify-between text-[11px] text-emerald-700 dark:text-emerald-300">
                        <span>Potongan Kode Promo ({activeAppliedPromo?.code})</span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatIdr(cartSummary.extraPromoDiscount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-[11px]">
                      <span className={t.textSec}>Ongkos Kirim</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {cartSummary.shippingFee === 0 ? 'GRATIS' : formatIdr(cartSummary.shippingFee)}
                      </span>
                    </div>
                    <div className={`pt-2 border-t ${t.border} flex justify-between items-center`}>
                      <span className="text-xs font-extrabold">Total Pembayaran</span>
                      <span className="text-base font-extrabold font-mono tabular-nums text-[#9A6B3F] dark:text-[#D6AE80]">
                        {formatIdr(cartSummary.totalAmount)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingOrder}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm"
                  >
                    <CreditCard className="w-4 h-4" />
                    {submittingOrder ? 'Memproses Pesanan...' : 'Buat Pesanan Sekarang'}
                  </button>
                </form>
              </GlinCard>
            </div>
          )}
        </div>
      )}

      {/* 3. PESANAN SAYA */}
      {activeSection === 'orders' && (
        <div className="space-y-4">
          {!portal?.myOrders || portal.myOrders.length === 0 ? (
            <GlinCard variant="liquid" t={t} className="p-8 text-center space-y-3">
              <ShoppingBag className={`w-10 h-10 mx-auto ${t.textSec}`} />
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold">Belum Ada Pesanan Furnitur</h2>
                <p className={`text-xs ${t.textSec}`}>
                  Pesanan yang Anda buat melalui keranjang belanja akan muncul di halaman ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('catalog')}
                className="px-4 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                Mulai Belanja Furnitur
              </button>
            </GlinCard>
          ) : (
            <div className="space-y-3">
              {portal.myOrders.map((order) => {
                const isPaid = order.paymentStatus === 'Lunas';
                const isPending = order.paymentStatus === 'Menunggu Pembayaran';
                return (
                  <GlinCard key={order.orderNumber} variant="liquid" t={t} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono font-extrabold">{order.orderNumber}</p>
                        <p className={`text-[11px] ${t.textSec}`}>
                          {order.createdAt} · {order.paymentMethod}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${
                            isPaid
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : isPending
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-red-500/15 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {order.paymentStatus}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-lg border ${t.border} ${t.surfaceVar} text-[10px] font-bold`}
                        >
                          {order.orderStatus}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {order.items.map((item, idx) => (
                        <div
                          key={`${order.orderNumber}-${item.productId}-${idx}`}
                          className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} flex items-center justify-between gap-3 text-xs`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {item.image && (
                              <img
                                src={item.image}
                                alt={item.name}
                                className="w-10 h-10 rounded-lg object-cover border border-black/10 shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="font-bold truncate">{item.name}</p>
                              <p className={`text-[11px] font-mono ${t.textSec}`}>
                                {item.qty} × {formatIdr(item.unitPrice)}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono font-bold tabular-nums shrink-0">
                            {formatIdr(item.qty * item.unitPrice)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div
                      className={`pt-2.5 border-t ${t.border} flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs`}
                    >
                      <div className={`space-y-0.5 text-[11px] ${t.textSec}`}>
                        <p className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#9A6B3F] shrink-0" />
                          <span>
                            {order.customerName} ({order.customerPhone}) — {order.address},{' '}
                            {order.city}
                          </span>
                        </p>
                        {order.discountAmount ? (
                          <p className="text-emerald-700 dark:text-emerald-300 font-semibold">
                            Total Hemat Diskon: {formatIdr(order.discountAmount)}
                            {order.discountCode ? ` (${order.discountCode})` : ''}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                        <div className="text-right">
                          <p className={`text-[10px] ${t.textSec}`}>
                            Ongkir:{' '}
                            {order.shippingFee ? formatIdr(order.shippingFee) : 'GRATIS'}
                          </p>
                          <p className="text-sm font-extrabold font-mono tabular-nums">
                            {formatIdr(order.totalAmount)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTrackingOrderNo(order.orderNumber);
                            onNavigateSection('tracking');
                          }}
                          className={`px-3 py-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap`}
                        >
                          <Truck className="w-3.5 h-3.5 text-[#9A6B3F]" />
                          Lacak Otomatis
                        </button>
                        {isPending && (
                          <button
                            type="button"
                            disabled={payingOrderNum === order.orderNumber}
                            onClick={() => handlePayOrder(order.orderNumber)}
                            className="px-3.5 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold whitespace-nowrap disabled:opacity-60"
                          >
                            {payingOrderNum === order.orderNumber
                              ? 'Memproses...'
                              : 'Konfirmasi Pembayaran'}
                          </button>
                        )}
                      </div>
                    </div>
                  </GlinCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3B. AUTO TRACKING PENGIRIMAN (KHUSUS PELANGGAN) */}
      {activeSection === 'tracking' && (() => {
        const allOrders = portal?.myOrders || [];
        const q = trackingSearch.trim().toLowerCase();
        const filteredOrders = allOrders.filter((o) => {
          const stage = typeof o.trackingStageIndex === 'number' ? o.trackingStageIndex : 1;
          const isUnpaid = o.paymentStatus === 'Menunggu Pembayaran';
          const isCanceled = o.paymentStatus === 'Dibatalkan';
          const isDone = !isUnpaid && !isCanceled && stage >= 4;
          const isActive = !isUnpaid && !isCanceled && stage < 4;

          if (trackingFilter === 'ACTIVE' && !isActive) return false;
          if (trackingFilter === 'UNPAID' && !isUnpaid) return false;
          if (trackingFilter === 'DONE' && !isDone) return false;
          if (!q) return true;
          return (
            o.orderNumber.toLowerCase().includes(q) ||
            String(o.trackingNumber || '').toLowerCase().includes(q) ||
            String(o.city || '').toLowerCase().includes(q) ||
            String(o.companyName || '').toLowerCase().includes(q) ||
            o.items.some((it) => it.name.toLowerCase().includes(q))
          );
        });

        const selectedOrder =
          filteredOrders.find((o) => o.orderNumber === selectedTrackingOrderNo) ||
          filteredOrders[0] ||
          allOrders[0] ||
          null;

        const activeCount = allOrders.filter(
          (o) =>
            o.paymentStatus !== 'Menunggu Pembayaran' &&
            o.paymentStatus !== 'Dibatalkan' &&
            (o.trackingStageIndex ?? 1) < 4
        ).length;
        const doneCount = allOrders.filter(
          (o) =>
            o.paymentStatus !== 'Menunggu Pembayaran' &&
            o.paymentStatus !== 'Dibatalkan' &&
            (o.trackingStageIndex ?? 1) >= 4
        ).length;

        const selectedStage = selectedOrder
          ? Math.max(0, Math.min(4, selectedOrder.trackingStageIndex ?? (selectedOrder.paymentStatus === 'Menunggu Pembayaran' ? 0 : 1)))
          : 0;
        const selectedCanceled =
          selectedOrder?.paymentStatus === 'Dibatalkan' || selectedOrder?.orderStatus === 'Dibatalkan';
        const selectedUnpaid = selectedOrder?.paymentStatus === 'Menunggu Pembayaran';
        const progressPercent = selectedCanceled
          ? 0
          : selectedUnpaid
          ? 12
          : Math.round(((selectedStage + 1) / 5) * 100);

        return (
          <div className="space-y-4">
            {/* Auto-Tracking Control Bar */}
            <GlinCard
              variant="liquid"
              t={t}
              className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="flex items-start sm:items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[#9A6B3F]/15 text-[#9A6B3F] dark:text-[#D6AE80] shrink-0">
                  <Navigation className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-extrabold">Auto Tracking Pengiriman Furnitur</h2>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 ${
                        autoTrackingEnabled
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : `${t.surfaceVar} ${t.textSec}`
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          autoTrackingEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-neutral-400'
                        }`}
                      />
                      {autoTrackingEnabled
                        ? `Auto-Sync Aktif (${trackingCountdown}d)`
                        : 'Auto-Sync Jeda'}
                    </span>
                  </div>
                  <p className={`text-[11px] mt-0.5 ${t.textSec}`}>
                    Total {allOrders.length} pesanan · {activeCount} sedang diproses/dikirim · {doneCount} tiba &amp; selesai
                    {lastTrackingSyncLabel ? ` · Pembaruan terakhir ${lastTrackingSyncLabel}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setAutoTrackingEnabled((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                    autoTrackingEnabled
                      ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                      : `${t.border} ${t.surfaceVar}`
                  }`}
                >
                  {autoTrackingEnabled ? 'Auto Tracking: ON' : 'Auto Tracking: OFF'}
                </button>
                <button
                  type="button"
                  disabled={trackingSyncing}
                  onClick={() => syncTrackingNow(false)}
                  className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${trackingSyncing ? 'animate-spin' : ''}`} />
                  Sinkronkan Sekarang
                </button>
              </div>
            </GlinCard>

            {allOrders.length === 0 ? (
              <GlinCard variant="liquid" t={t} className="p-8 text-center space-y-3">
                <Truck className={`w-10 h-10 mx-auto ${t.textSec}`} />
                <div className="space-y-1">
                  <h3 className="text-sm font-extrabold">Belum Ada Pengiriman untuk Dilacak</h3>
                  <p className={`text-xs ${t.textSec}`}>
                    Setelah Anda melakukan pemesanan furnitur, resi dan status armada akan muncul otomatis di sini.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateSection('catalog')}
                  className="px-4 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  Belanja Furnitur Sekarang
                </button>
              </GlinCard>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Left Column: Filter + Order Selector List */}
                <div className="lg:col-span-5 space-y-3">
                  <GlinCard variant="glass" t={t} className="p-3.5 space-y-2.5">
                    <div className="relative">
                      <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${t.textSec}`} />
                      <input
                        value={trackingSearch}
                        onChange={(e) => setTrackingSearch(e.target.value)}
                        placeholder="Cari nomor order, resi RRL-TRK, atau produk..."
                        className={`w-full pl-8 pr-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'ALL', label: 'Semua' },
                          { id: 'ACTIVE', label: 'Aktif Dikirim' },
                          { id: 'UNPAID', label: 'Menunggu Bayar' },
                          { id: 'DONE', label: 'Selesai' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setTrackingFilter(tab.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            trackingFilter === tab.id
                              ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                              : `${t.border} ${t.surfaceVar} ${t.textSec}`
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </GlinCard>

                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
                    {filteredOrders.length === 0 ? (
                      <GlinCard variant="liquid" t={t} className="p-5 text-center text-xs">
                        <p className={t.textSec}>Tidak ada pengiriman yang cocok dengan pencarian.</p>
                      </GlinCard>
                    ) : (
                      filteredOrders.map((ord) => {
                        const isSelected = selectedOrder?.orderNumber === ord.orderNumber;
                        const ordStage = ord.trackingStageIndex ?? (ord.paymentStatus === 'Menunggu Pembayaran' ? 0 : 1);
                        const isDone =
                          ord.paymentStatus !== 'Menunggu Pembayaran' &&
                          ord.paymentStatus !== 'Dibatalkan' &&
                          ordStage >= 4;
                        return (
                          <button
                            key={ord.orderNumber}
                            type="button"
                            onClick={() => setSelectedTrackingOrderNo(ord.orderNumber)}
                            className={`w-full text-left p-3.5 rounded-2xl border transition-all space-y-2 ${
                              isSelected
                                ? 'border-[#9A6B3F] bg-[#9A6B3F]/10 shadow-sm'
                                : `${t.border} ${t.surface} hover:border-[#9A6B3F]/60`
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-mono font-extrabold truncate">
                                  {ord.orderNumber}
                                </p>
                                <p className={`text-[10px] font-mono ${t.primary}`}>
                                  Resi: {ord.trackingNumber || `RRL-TRK-${ord.orderNumber.replace(/^ORD-RRL-/, '')}`}
                                </p>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                  ord.paymentStatus === 'Dibatalkan'
                                    ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                    : ord.paymentStatus === 'Menunggu Pembayaran'
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : isDone
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-[#9A6B3F]/15 text-[#9A6B3F] dark:text-[#D6AE80]'
                                }`}
                              >
                                {ord.orderStatus}
                              </span>
                            </div>

                            <p className="text-[11px] font-semibold truncate">
                              {ord.items.map((i) => `${i.name} (${i.qty})`).join(', ')}
                            </p>

                            <div className={`flex items-center justify-between text-[10px] ${t.textSec}`}>
                              <span className="inline-flex items-center gap-1 truncate">
                                <MapPin className="w-3 h-3 text-[#9A6B3F] shrink-0" />
                                {ord.city}
                              </span>
                              <span className="font-mono font-semibold shrink-0">
                                {ord.estimatedArrival || '-'}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Column: Live Auto Tracking Timeline & Armada Details */}
                <div className="lg:col-span-7">
                  {selectedOrder && (
                    <GlinCard variant="liquid" t={t} className="p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-black/10 dark:border-white/10">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-mono font-extrabold">
                              {selectedOrder.orderNumber}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[#2B2620] text-[#FAF8F4] text-[10px] font-mono font-bold">
                              {selectedOrder.trackingNumber || `RRL-TRK-${selectedOrder.orderNumber.replace(/^ORD-RRL-/, '')}`}
                            </span>
                          </div>
                          <p className={`text-xs ${t.textSec}`}>
                            {selectedOrder.companyName || selectedOrder.customerName} · {selectedOrder.city}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {selectedUnpaid ? (
                            <button
                              type="button"
                              disabled={payingOrderNum === selectedOrder.orderNumber}
                              onClick={() => handlePayOrder(selectedOrder.orderNumber)}
                              className="px-3.5 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold disabled:opacity-60"
                            >
                              {payingOrderNum === selectedOrder.orderNumber
                                ? 'Memproses...'
                                : 'Konfirmasi Pembayaran'}
                            </button>
                          ) : !selectedCanceled && selectedStage < 4 ? (
                            <button
                              type="button"
                              disabled={advancingOrderNo === selectedOrder.orderNumber}
                              onClick={() => handleAdvanceOrderTracking(selectedOrder.orderNumber)}
                              className="px-3.5 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  advancingOrderNo === selectedOrder.orderNumber ? 'animate-spin' : ''
                                }`}
                              />
                              Lacak Tahap Berikutnya
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar} space-y-2`}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold flex items-center gap-1.5">
                            <Truck className="w-4 h-4 text-[#9A6B3F]" />
                            {selectedOrder.currentCheckpoint || selectedOrder.orderStatus}
                          </span>
                          <span className="font-mono font-extrabold text-[#9A6B3F] dark:text-[#D6AE80]">
                            {progressPercent}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              selectedCanceled
                                ? 'bg-red-500'
                                : selectedStage >= 4
                                ? 'bg-emerald-600'
                                : 'bg-[#9A6B3F]'
                            }`}
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                          <div>
                            <p className={t.textSec}>Armada &amp; Kurir</p>
                            <p className="font-bold">{selectedOrder.driverName || 'Armada Ruangrupa'}</p>
                          </div>
                          <div>
                            <p className={t.textSec}>Kontak Kurir</p>
                            <p className="font-mono font-bold inline-flex items-center gap-1">
                              <Phone className="w-3 h-3 text-[#9A6B3F]" />
                              {selectedOrder.driverPhone || '0812-8400-2211'}
                            </p>
                          </div>
                          <div>
                            <p className={t.textSec}>Estimasi Tiba</p>
                            <p className="font-mono font-bold inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-[#9A6B3F]" />
                              {selectedOrder.estimatedArrival || '-'}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Vertical Live Checkpoint Timeline */}
                      <div className="space-y-3">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#9A6B3F] dark:text-[#D6AE80]">
                          Linimasa Perjalanan Pengiriman
                        </h3>
                        <div className="space-y-2.5">
                          {(selectedOrder.trackingEvents || []).map((ev, idx) => {
                            const isCurrent =
                              !selectedCanceled &&
                              ((selectedUnpaid && idx === 0) || (!selectedUnpaid && idx === selectedStage));
                            return (
                              <div
                                key={`${selectedOrder.orderNumber}-trk-${ev.stageIndex}`}
                                className={`p-3 rounded-xl border transition-all flex items-start gap-3 ${
                                  isCurrent
                                    ? 'border-[#9A6B3F] bg-[#9A6B3F]/10'
                                    : ev.completed
                                    ? `${t.border} ${t.surfaceVar}`
                                    : `${t.border} opacity-55`
                                }`}
                              >
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-[11px] font-mono font-extrabold ${
                                    ev.completed
                                      ? 'bg-emerald-600 text-white'
                                      : isCurrent
                                      ? 'bg-[#9A6B3F] text-white animate-pulse'
                                      : 'bg-black/10 dark:bg-white/10'
                                  }`}
                                >
                                  {ev.completed ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                                </div>
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-extrabold">{ev.title}</p>
                                    <span className={`text-[10px] font-mono ${t.textSec}`}>
                                      {ev.timestampLabel}
                                    </span>
                                  </div>
                                  <p className={`text-[11px] ${t.textSec}`}>{ev.description}</p>
                                  <p className={`text-[10px] font-semibold ${t.primary}`}>
                                    Lokasi: {ev.location}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Destination & Items Summary */}
                      <div className={`pt-3 border-t ${t.border} flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] ${t.textSec}`}>
                        <span>
                          Tujuan: <strong className={t.text}>{selectedOrder.address}, {selectedOrder.city}</strong>
                        </span>
                        <span className="font-mono font-bold text-[#9A6B3F] dark:text-[#D6AE80]">
                          Total {selectedOrder.items.reduce((s, i) => s + i.qty, 0)} unit · {formatIdr(selectedOrder.totalAmount)}
                        </span>
                      </div>
                    </GlinCard>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 4. PROMOS */}
      {activeSection === 'promos' && (
        <div className="space-y-4">
          {!portal?.promos || portal.promos.length === 0 ? (
            <GlinCard variant="liquid" t={t} className="p-8 text-center space-y-2">
              <Tag className={`w-8 h-8 mx-auto ${t.textSec}`} />
              <p className="text-sm font-bold">Belum ada promo aktif saat ini</p>
              <p className={`text-xs ${t.textSec}`}>
                Penawaran khusus dan kupon diskon akan tampil di halaman ini ketika diterbitkan oleh tim Ruangrupa Living.
              </p>
            </GlinCard>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {portal.promos.map((promo) => (
                <GlinCard key={promo.id} variant="liquid" spotlight t={t} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border ${t.border} ${t.surfaceVar} text-[10px] font-mono font-bold ${t.primary}`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {promo.code}
                      </span>
                      <h3 className="text-sm font-extrabold mt-2">{promo.title}</h3>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-600/35 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold font-mono tabular-nums">
                      -{promo.discountPercent}%
                    </span>
                  </div>
                  <p className={`text-xs ${t.textSec}`}>
                    {promo.description || 'Promo khusus pelanggan furnitur Ruangrupa Living.'}
                  </p>
                  <div className={`pt-2.5 border-t ${t.border} flex items-center justify-between gap-2`}>
                    <span className={`text-[11px] ${t.textSec}`}>
                      Segmen: <strong className={t.text}>{promo.targetTier}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePromoClick(promo.id, promo.code)}
                      className="px-3 py-1.5 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-bold"
                    >
                      {copiedPromoCode === promo.code ? 'Kode Diterapkan' : 'Gunakan Kode'}
                    </button>
                  </div>
                </GlinCard>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. SATISFACTION SURVEY */}
      {activeSection === 'surveys' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <GlinCard variant="liquid" t={t} className="lg:col-span-6 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquareHeart className="w-4 h-4 text-[#9A6B3F]" />
              <div>
                <h2 className="text-sm font-extrabold">Penilaian Kepuasan Pelanggan</h2>
                <p className={`text-xs ${t.textSec}`}>
                  Masukan Anda membantu kami meningkatkan kualitas produk furnitur dan pengiriman.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitSurvey} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Kepuasan Layanan (CSAT 1–5): <strong className={t.text}>{csatScore}/5</strong>
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCsatScore(val)}
                      className={`flex-1 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition-colors ${
                        csatScore === val
                          ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                          : `${t.border} ${t.surfaceVar} ${t.textSec}`
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Kesediaan Merekomendasikan (NPS 0–10):{' '}
                  <strong className={t.text}>{npsScore}/10</strong>
                </label>
                <div className="grid grid-cols-6 sm:grid-cols-11 gap-1">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setNpsScore(val)}
                      className={`py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-colors ${
                        npsScore === val
                          ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                          : `${t.border} ${t.surfaceVar} ${t.textSec}`
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Kemudahan Proses (CES 1–5): <strong className={t.text}>{cesScore}/5</strong>
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCesScore(val)}
                      className={`flex-1 py-2 rounded-xl border text-xs font-bold transition-colors ${
                        cesScore === val
                          ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                          : `${t.border} ${t.surfaceVar} ${t.textSec}`
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Komentar &amp; Saran (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={surveyComment}
                  onChange={(e) => setSurveyComment(e.target.value)}
                  placeholder="Bagikan pengalaman belanja furnitur Anda bersama Ruangrupa Living..."
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                />
              </div>

              <button
                type="submit"
                disabled={submittingSurvey}
                className="w-full py-2.5 px-4 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingSurvey ? 'Mengirim...' : 'Kirim Penilaian'}
              </button>
            </form>
          </GlinCard>

          <GlinCard variant="liquid" t={t} className="lg:col-span-6 p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Riwayat Penilaian Anda</h3>
            {!portal?.mySurveys || portal.mySurveys.length === 0 ? (
              <p className={`text-xs ${t.textSec} py-6 text-center`}>
                Belum ada riwayat penilaian yang dikirim.
              </p>
            ) : (
              <div className="space-y-2.5">
                {portal.mySurveys.map((srv) => (
                  <div
                    key={srv.id}
                    className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} space-y-1`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold font-mono">
                        CSAT {srv.csatScore}/5 · NPS {srv.npsScore}/10 · CES {srv.cesScore}/5
                      </span>
                      <span className={t.textSec}>{srv.surveyDate}</span>
                    </div>
                    {srv.comment && <p className={`text-xs ${t.textSec}`}>{srv.comment}</p>}
                  </div>
                ))}
              </div>
            )}
          </GlinCard>
        </div>
      )}

      {/* 6. COMPLAINTS & SUPPORT */}
      {activeSection === 'complaints' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <GlinCard variant="liquid" t={t} className="lg:col-span-5 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-[#9A6B3F]" />
              <div>
                <h2 className="text-sm font-extrabold">Bantuan &amp; Pengajuan Keluhan</h2>
                <p className={`text-xs ${t.textSec}`}>
                  Kirim kendala pesanan, pengiriman, atau perakitan furnitur ke tim kami.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitComplaint} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>Kategori</label>
                <select
                  value={complaintCategory}
                  onChange={(e) => setComplaintCategory(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                >
                  <option value="Kualitas & Kondisi Furnitur">Kualitas &amp; Kondisi Furnitur</option>
                  <option value="Pengiriman & Perakitan">Pengiriman &amp; Perakitan</option>
                  <option value="Pembayaran & Promo">Pembayaran &amp; Promo</option>
                  <option value="Stok & Ketersediaan">Stok &amp; Ketersediaan</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Deskripsi Keluhan / Permintaan *
                </label>
                <textarea
                  rows={4}
                  value={complaintDescription}
                  onChange={(e) => setComplaintDescription(e.target.value)}
                  placeholder="Jelaskan kendala atau pertanyaan Anda secara singkat..."
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                />
              </div>
              <button
                type="submit"
                disabled={submittingComplaint}
                className="w-full py-2.5 px-4 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingComplaint ? 'Mengirim...' : 'Kirim Tiket Bantuan'}
              </button>
            </form>
          </GlinCard>

          <GlinCard variant="liquid" t={t} className="lg:col-span-7 p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Tiket Bantuan Anda</h3>
            {!portal?.myComplaints || portal.myComplaints.length === 0 ? (
              <p className={`text-xs ${t.textSec} py-6 text-center`}>
                Belum ada tiket bantuan atau keluhan yang dikirim.
              </p>
            ) : (
              <div className="space-y-2.5">
                {portal.myComplaints.map((ticket) => (
                  <div
                    key={ticket.id}
                    className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar} space-y-1.5`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-bold">{ticket.ticketCode}</span>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          ticket.status === 'Selesai'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : ticket.status === 'Diproses'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-red-500/15 text-red-700 dark:text-red-300'
                        }`}
                      >
                        {ticket.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold">{ticket.category}</p>
                    <p className={`text-xs ${t.textSec}`}>{ticket.description}</p>
                    <p className={`text-[10px] ${t.textSec}`}>Dibuka: {ticket.openedAt}</p>
                  </div>
                ))}
              </div>
            )}
          </GlinCard>
        </div>
      )}

      {/* Product Detail Modal */}
      {viewedProduct && (
        <div
          className="fixed inset-0 z-[85] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`w-full max-w-lg rounded-2xl border ${t.border} ${t.surface} ${t.text} shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]`}
          >
            <div className="px-4 py-3 bg-[#2B2620] text-[#FAF8F4] flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[10px] font-mono text-[#D6AE80]">
                  {viewedProduct.modelName || viewedProduct.sku} · {viewedProduct.sku}
                </p>
                <h3 className="text-sm font-extrabold truncate">{viewedProduct.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewedProduct(null)}
                className="p-1 rounded-lg hover:bg-white/15"
                aria-label="Tutup Detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 space-y-3 text-xs">
              {viewedProduct.image && (
                <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#EFEAE0] dark:bg-[#2E2922]">
                  <img
                    src={viewedProduct.image}
                    alt={viewedProduct.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className={`font-semibold ${t.primary}`}>{viewedProduct.flavor}</span>
                <span className={`px-2 py-0.5 rounded-lg border ${t.border} ${t.surfaceVar} text-[10px] font-bold`}>
                  {viewedProduct.category}
                </span>
              </div>

              <p className={`leading-relaxed ${t.textSec}`}>{viewedProduct.description}</p>

              <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} flex items-center justify-between gap-2`}>
                <div>
                  <p className={`text-[11px] ${t.textSec}`}>Harga Produk</p>
                  <p className="text-base font-extrabold font-mono tabular-nums">
                    {formatIdr(getEffectivePrice(viewedProduct))}
                  </p>
                  {viewedProduct.promoDiscount > 0 && (
                    <p className={`text-[10px] line-through font-mono ${t.textSec}`}>
                      {formatIdr(viewedProduct.price)}
                    </p>
                  )}
                </div>
                <div className="text-right space-y-1">
                  <p className={`text-[11px] ${t.textSec}`}>
                    Stok: <strong className={t.text}>{viewedProduct.stock}</strong> ·{' '}
                    <span className={t.primary}>Min. Order 20 unit</span>
                  </p>
                  <div className={`inline-flex items-center rounded-xl border ${t.border} ${t.surface}`}>
                    <button
                      type="button"
                      disabled={detailQty <= 20}
                      onClick={() => setDetailQty((q) => Math.max(20, q - 1))}
                      className="p-1.5 hover:text-[#9A6B3F] disabled:opacity-35"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={20}
                      max={viewedProduct.stock}
                      value={detailQty}
                      onChange={(e) => {
                        const v = Math.floor(Number(e.target.value));
                        if (Number.isFinite(v) && v >= 20) {
                          setDetailQty(Math.min(Math.max(20, viewedProduct.stock), v));
                        }
                      }}
                      onBlur={(e) => {
                        const v = Math.floor(Number(e.target.value) || 20);
                        setDetailQty(Math.min(Math.max(20, viewedProduct.stock), Math.max(20, v)));
                      }}
                      className="w-12 text-center bg-transparent font-mono font-bold focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={detailQty >= viewedProduct.stock}
                      onClick={() =>
                        setDetailQty((q) => Math.min(Math.max(20, viewedProduct.stock), q + 1))
                      }
                      className="p-1.5 hover:text-[#9A6B3F] disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {portal?.settings?.whatsapp && (
                <p className={`text-[11px] ${t.textSec}`}>
                  Konsultasi furnitur via WhatsApp:{' '}
                  <strong className={t.text}>{portal.settings.whatsapp}</strong>
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = viewedProduct.id;
                    setViewedProduct(null);
                    onOpen3D(targetId);
                  }}
                  className={`px-3 py-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] font-bold flex items-center gap-1.5`}
                >
                  <Box className="w-3.5 h-3.5 text-[#9A6B3F]" />
                  Lihat 3D
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleWishlist(viewedProduct)}
                  className={`px-3 py-2 rounded-xl border ${t.border} font-bold flex items-center gap-1.5`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#9A6B3F]" />
                  {wishlistIds.includes(viewedProduct.id) ? 'Tersimpan' : 'Simpan'}
                </button>
                <button
                  type="button"
                  disabled={viewedProduct.stock <= 0}
                  onClick={() => handleAddProductToCart(viewedProduct, detailQty, false)}
                  className={`flex-1 py-2 px-3 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50`}
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  + Keranjang
                </button>
                <button
                  type="button"
                  disabled={viewedProduct.stock <= 0}
                  onClick={() => handleAddProductToCart(viewedProduct, detailQty, true)}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  Beli Sekarang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
