import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Box, Edit3, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { StoreProduct, ThemeTokens } from '../types/crm';
import { formatIdr, getCuratedWarehouseStock, getEffectivePrice } from '../data/seedData';
import { GlinCard } from './GlinUiPrimitives';

export interface ProductEditorPayload {
  id?: number;
  sku: string;
  name: string;
  category: string;
  flavor: string;
  description: string;
  price: number;
  stock: number;
  promoDiscount: number;
  promoLabel?: string;
  image: string;
  isFeatured: boolean;
}

interface CatalogManagerSectionProps {
  t: ThemeTokens;
  products: StoreProduct[];
  onSaveProduct: (payload: ProductEditorPayload) => void;
  onAdjustStock: (productId: number, delta: number) => void;
  onDeleteProduct: (productId: number) => void;
  onOpen3D: (productId: number) => void;
  onShowToast: (msg: string) => void;
}

export default function CatalogManagerSection({
  t,
  products,
  onSaveProduct,
  onAdjustStock,
  onDeleteProduct,
  onOpen3D,
  onShowToast,
}: CatalogManagerSectionProps) {
  const [pkgSearch, setPkgSearch] = useState('');
  const [pkgCategory, setPkgCategory] = useState('ALL');
  const [editingPkg, setEditingPkg] = useState<StoreProduct | null>(null);
  const [pkgModalOpen, setPkgModalOpen] = useState(false);
  const [pkgConfirmDeleteId, setPkgConfirmDeleteId] = useState<number | null>(null);
  const [pkgForm, setPkgForm] = useState({
    sku: '',
    name: '',
    category: 'Rak & Penyimpanan',
    flavor: 'Finishing Natural',
    description: '',
    price: '1490000',
    stock: '10',
    promoDiscount: '0',
    promoLabel: '',
    image: '/assets/furniture/rak-raka.jpg',
    isFeatured: true,
  });

  const packageCategories = useMemo(
    () => ['ALL', ...Array.from(new Set(products.map((p) => p.category)))],
    [products]
  );

  const filteredPackages = useMemo(() => {
    const q = pkgSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (pkgCategory !== 'ALL' && p.category !== pkgCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [products, pkgCategory, pkgSearch]);

  const openNewPackageModal = () => {
    setEditingPkg(null);
    setPkgForm({
      sku: `RRL-FR-${String(products.length + 1).padStart(2, '0')}`,
      name: '',
      category: 'Rak & Penyimpanan',
      flavor: 'Finishing Natural',
      description: '',
      price: '1490000',
      stock: '10',
      promoDiscount: '0',
      promoLabel: '',
      image: '/assets/furniture/rak-raka.jpg',
      isFeatured: true,
    });
    setPkgModalOpen(true);
  };

  const openEditPackageModal = (pkg: StoreProduct) => {
    setEditingPkg(pkg);
    setPkgForm({
      sku: pkg.sku,
      name: pkg.name,
      category: pkg.category,
      flavor: pkg.flavor,
      description: pkg.description,
      price: String(pkg.price),
      stock: String(pkg.stock),
      promoDiscount: String(pkg.promoDiscount),
      promoLabel: pkg.promoLabel || '',
      image: pkg.image || '',
      isFeatured: pkg.isFeatured,
    });
    setPkgModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!pkgForm.name.trim() || !pkgForm.sku.trim()) {
      onShowToast('Kode SKU dan nama produk furnitur wajib diisi.');
      return;
    }
    const price = Math.max(0, Number(pkgForm.price) || 0);
    const stock = Math.max(0, Number(pkgForm.stock) || 0);
    const promoDiscount = Math.min(80, Math.max(0, Number(pkgForm.promoDiscount) || 0));

    onSaveProduct({
      id: editingPkg?.id,
      sku: pkgForm.sku.trim().toUpperCase(),
      name: pkgForm.name.trim(),
      category: pkgForm.category.trim(),
      flavor: pkgForm.flavor.trim() || 'Finishing Natural',
      description: pkgForm.description.trim(),
      price,
      stock,
      promoDiscount,
      promoLabel: pkgForm.promoLabel.trim() || undefined,
      image: pkgForm.image.trim() || editingPkg?.image || '/assets/furniture/rak-raka.jpg',
      isFeatured: pkgForm.isFeatured,
    });
    setPkgModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <GlinCard
        variant="glass"
        t={t}
        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search
              className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${t.textSec}`}
            />
            <input
              value={pkgSearch}
              onChange={(e) => setPkgSearch(e.target.value)}
              placeholder="Cari kode SKU atau nama furnitur..."
              className={`w-full pl-9 pr-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
            />
          </div>
          <select
            value={pkgCategory}
            onChange={(e) => setPkgCategory(e.target.value)}
            className={`px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
          >
            {packageCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL' ? 'Semua Kategori Furnitur' : cat}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={openNewPackageModal}
          className="px-3.5 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Tambah Produk Furnitur
        </button>
      </GlinCard>

      {filteredPackages.length === 0 ? (
        <GlinCard variant="liquid" t={t} className="p-8 text-center space-y-2">
          <p className="text-sm font-extrabold">Produk furnitur tidak ditemukan</p>
          <p className={`text-xs ${t.textSec}`}>
            Coba ubah kata kunci pencarian atau pilih kategori lain.
          </p>
        </GlinCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPackages.map((pkg) => {
            const effectivePrice = getEffectivePrice(pkg);
            const currentStock =
              typeof pkg.stock === 'number'
                ? pkg.stock
                : getCuratedWarehouseStock(pkg.id);
            const isDeleting = pkgConfirmDeleteId === pkg.id;
            return (
              <GlinCard
                key={pkg.id}
                variant="liquid"
                spotlight
                t={t}
                className="overflow-hidden flex flex-col justify-between gap-3"
              >
                <div>
                  {pkg.image && (
                    <div className="aspect-[16/10] w-full overflow-hidden bg-[#EFEAE0] dark:bg-[#2E2922]">
                      <img
                        src={pkg.image}
                        alt={pkg.name}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-4 pb-0 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-lg border ${t.border} ${t.surfaceVar} text-[10px] font-mono font-bold ${t.primary}`}
                      >
                        {pkg.sku}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {pkg.promoDiscount > 0 && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-600/35 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            -{pkg.promoDiscount}%
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-lg border ${t.border} ${t.surfaceVar} text-[10px] font-semibold ${t.textSec}`}
                        >
                          {pkg.category}
                        </span>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-extrabold leading-snug">{pkg.name}</h3>
                      <p className={`text-[11px] font-medium mt-0.5 ${t.primary}`}>
                        {pkg.flavor}
                      </p>
                    </div>

                    <p className={`text-xs leading-relaxed ${t.textSec}`}>
                      {pkg.description}
                    </p>
                  </div>
                </div>

                <div className={`px-4 pb-4 pt-3 border-t ${t.border} space-y-2.5`}>
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <p className={`text-[10px] ${t.textSec}`}>Harga Produk</p>
                      <p className="text-sm font-extrabold font-mono tabular-nums">
                        {formatIdr(effectivePrice)}
                      </p>
                      {pkg.promoDiscount > 0 && (
                        <p className={`text-[10px] line-through font-mono ${t.textSec}`}>
                          {formatIdr(pkg.price)}
                        </p>
                      )}
                    </div>
                    <div className="text-right space-y-1">
                      <p className={`text-[10px] ${t.textSec}`}>
                        Terjual {pkg.totalSold} unit
                      </p>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAdjustStock(pkg.id, -1)}
                          className={`p-1 rounded-lg border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F]`}
                          title="Kurangi Stok"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-1.5 text-xs font-bold font-mono tabular-nums">
                          Stok {currentStock}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAdjustStock(pkg.id, 1)}
                          className={`p-1 rounded-lg border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F]`}
                          title="Tambah Stok"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isDeleting ? (
                    <div className="flex items-center justify-between gap-2 p-2 rounded-xl border border-red-500/35 bg-red-500/10 text-[11px]">
                      <span className="font-bold text-red-700 dark:text-red-300">
                        Hapus produk ini?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPkgConfirmDeleteId(null)}
                          className={`px-2 py-1 rounded-lg border ${t.border} ${t.surface} font-semibold`}
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProduct(pkg.id);
                            setPkgConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 rounded-lg bg-red-600 text-white font-bold"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpen3D(pkg.id)}
                        className={`py-1.5 px-2.5 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold flex items-center justify-center gap-1`}
                        title="Inspeksi 3D Produk"
                      >
                        <Box className="w-3.5 h-3.5 text-[#9A6B3F]" />
                        3D
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditPackageModal(pkg)}
                        className={`flex-1 py-1.5 px-2.5 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] text-xs font-bold flex items-center justify-center gap-1.5`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setPkgConfirmDeleteId(pkg.id)}
                        className={`py-1.5 px-2.5 rounded-xl border ${t.border} hover:border-red-500/50 hover:text-red-600 text-xs font-bold`}
                        aria-label="Hapus Produk"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </GlinCard>
            );
          })}
        </div>
      )}

      {pkgModalOpen && (
        <div
          className="fixed inset-0 z-[85] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`w-full max-w-lg rounded-2xl border ${t.border} ${t.surface} ${t.text} shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]`}
          >
            <div className="px-4 py-3 bg-[#2B2620] text-[#FAF8F4] flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                {editingPkg ? 'Edit Produk Furnitur' : 'Tambah Produk Furnitur'}
              </h3>
              <button
                type="button"
                onClick={() => setPkgModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={`block text-[11px] font-semibold ${t.textSec}`}>Kode SKU *</label>
                  <input
                    value={pkgForm.sku}
                    onChange={(e) => setPkgForm((f) => ({ ...f, sku: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`block text-[11px] font-semibold ${t.textSec}`}>Kategori</label>
                  <input
                    list="furniture-category-presets"
                    value={pkgForm.category}
                    onChange={(e) => setPkgForm((f) => ({ ...f, category: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                  />
                  <datalist id="furniture-category-presets">
                    <option value="Rak & Penyimpanan" />
                    <option value="Meja Tamu" />
                    <option value="Kamar Tidur" />
                    <option value="Kursi & Lounge" />
                    <option value="Meja Kerja" />
                    <option value="Laci & Kabinet" />
                    <option value="Pencahayaan" />
                  </datalist>
                </div>
              </div>
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Nama Produk Furnitur *
                </label>
                <input
                  value={pkgForm.name}
                  onChange={(e) => setPkgForm((f) => ({ ...f, name: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className={`block text-[11px] font-semibold ${t.textSec}`}>Harga (IDR)</label>
                  <input
                    type="number"
                    min={0}
                    value={pkgForm.price}
                    onChange={(e) => setPkgForm((f) => ({ ...f, price: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`block text-[11px] font-semibold ${t.textSec}`}>Stok Gudang</label>
                  <input
                    type="number"
                    min={0}
                    value={pkgForm.stock}
                    onChange={(e) => setPkgForm((f) => ({ ...f, stock: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`block text-[11px] font-semibold ${t.textSec}`}>Diskon (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={pkgForm.promoDiscount}
                    onChange={(e) => setPkgForm((f) => ({ ...f, promoDiscount: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                    Varian / Finishing
                  </label>
                  <input
                    value={pkgForm.flavor}
                    onChange={(e) => setPkgForm((f) => ({ ...f, flavor: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                    URL Gambar Produk
                  </label>
                  <input
                    value={pkgForm.image}
                    onChange={(e) => setPkgForm((f) => ({ ...f, image: e.target.value }))}
                    placeholder="/assets/furniture/rak-raka.jpg"
                    className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs font-mono`}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>Deskripsi Produk</label>
                <textarea
                  rows={3}
                  value={pkgForm.description}
                  onChange={(e) => setPkgForm((f) => ({ ...f, description: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs`}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPkgModalOpen(false)}
                  className={`px-3.5 py-2 rounded-xl border ${t.border} font-semibold`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] font-extrabold"
                >
                  Simpan Produk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
