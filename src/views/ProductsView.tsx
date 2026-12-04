import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Download,
  Pencil,
  Trash2,
  Printer,
  Wand2,
  Camera,
  Package,
  AlertTriangle,
  QrCode,
} from 'lucide-react';
import { Language, Product, StaffRole, StoreSettings } from '../types';
import { exportToCsv, formatINR } from '../utils/billing';
import { generateIndianEan13 } from '../utils/ean13';
import { t } from '../utils/i18n';
import { BottomSheet } from '../components/BottomSheet';
import { Ean13Barcode } from '../components/Ean13Barcode';
import { BarcodeLabelModal } from '../components/BarcodeLabelModal';

interface ProductsViewProps {
  products: Product[];
  settings: StoreSettings;
  lang: Language;
  activeRole: StaffRole;
  prefillBarcode?: string | null;
  openAddTrigger?: number;
  onClearPrefillBarcode: () => void;
  onSaveProduct: (product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>, editId?: string) => void;
  onDeleteProduct: (productId: string) => void;
  onGenerateProductQr?: (product: Product) => void;
}

const CATEGORIES = [
  'Grains & Rice',
  'Edible Oil',
  'Spices & Salt',
  'Snacks & Noodles',
  'Beverages',
  'Pulses',
  'Dairy',
  'Home Care',
  'Personal Care',
  'General Grocery',
];

const UNITS = ['Pack', 'Bag', 'Kg', 'Litre', 'Pouch', 'Bottle', 'Piece', 'Box', 'Dozen'];

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  settings,
  lang,
  activeRole,
  prefillBarcode,
  openAddTrigger,
  onClearPrefillBarcode,
  onSaveProduct,
  onDeleteProduct,
  onGenerateProductQr,
}) => {
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // Form fields
  const [nameEn, setNameEn] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [barcode, setBarcode] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [stock, setStock] = useState('');
  const [minStock, setMinStock] = useState(String(settings.lowStockDefaultThreshold));
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [unit, setUnit] = useState(UNITS[0]);
  const [imageData, setImageData] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canSeePurchasePrice = activeRole !== 'Cashier';

  const openAddForm = (initialBarcode?: string) => {
    setEditingId(null);
    setNameEn('');
    setNameBn('');
    setBarcode(initialBarcode || generateIndianEan13());
    setPurchasePrice('');
    setSellingPrice('');
    setWholesalePrice('');
    setStock('10');
    setMinStock(String(settings.lowStockDefaultThreshold));
    setCategory(CATEGORIES[0]);
    setUnit(UNITS[0]);
    setImageData(undefined);
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (product: Product) => {
    setEditingId(product.id);
    setNameEn(product.nameEn);
    setNameBn(product.nameBn);
    setBarcode(product.barcode);
    setPurchasePrice(String(product.purchasePrice));
    setSellingPrice(String(product.sellingPrice));
    setWholesalePrice(String(product.wholesalePrice));
    setStock(String(product.stock));
    setMinStock(String(product.minStock));
    setCategory(product.category);
    setUnit(product.unit);
    setImageData(product.imageData);
    setFormError('');
    setFormOpen(true);
  };

  useEffect(() => {
    if (prefillBarcode) {
      openAddForm(prefillBarcode);
      onClearPrefillBarcode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillBarcode]);

  useEffect(() => {
    if (openAddTrigger && openAddTrigger > 0) {
      openAddForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddTrigger]);

  const categoriesAvailable = useMemo(() => {
    const set = new Set<string>(['All']);
    products.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'low' && !(p.stock > 0 && p.stock <= p.minStock)) return false;
      if (stockFilter === 'out' && p.stock > 0) return false;
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.nameEn.toLowerCase().includes(q) ||
        p.nameBn.toLowerCase().includes(q) ||
        p.barcode.includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, query, stockFilter, categoryFilter]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!nameEn.trim()) {
      setFormError('Product Name (EN) is required.');
      return;
    }
    const sp = Number(sellingPrice);
    const pp = Number(purchasePrice);
    const wp = wholesalePrice.trim() ? Number(wholesalePrice) : sp;
    const st = Number(stock);
    if (!Number.isFinite(sp) || sp <= 0) {
      setFormError('Enter a valid Selling Price greater than 0.');
      return;
    }
    if (!Number.isFinite(pp) || pp < 0) {
      setFormError('Enter a valid Purchase Price.');
      return;
    }
    if (!Number.isFinite(st) || st < 0) {
      setFormError('Enter a valid Current Stock.');
      return;
    }

    onSaveProduct(
      {
        nameEn: nameEn.trim(),
        nameBn: nameBn.trim() || nameEn.trim(),
        barcode: barcode.trim() || generateIndianEan13(),
        purchasePrice: pp,
        sellingPrice: sp,
        wholesalePrice: Number.isFinite(wp) && wp > 0 ? wp : sp,
        stock: Math.floor(st),
        minStock: Math.max(1, Math.floor(Number(minStock) || settings.lowStockDefaultThreshold)),
        category,
        unit,
        imageData,
      },
      editingId || undefined
    );
    setFormOpen(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'Product Name (EN)',
      'Bengali Name',
      'Barcode',
      'Category',
      'Unit',
      'Purchase Price',
      'Selling Price',
      'Wholesale Price',
      'Current Stock',
    ];
    const rows = filteredProducts.map((p) => [
      p.nameEn,
      p.nameBn,
      p.barcode,
      p.category,
      p.unit,
      canSeePurchasePrice ? p.purchasePrice : 'Restricted',
      p.sellingPrice,
      p.wholesalePrice,
      p.stock,
    ]);
    exportToCsv('shajahan-store-products.csv', headers, rows);
  };

  return (
    <div className="px-3.5 py-3.5 space-y-3.5">
      {/* Top Action Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products or barcode..."
            aria-label="Search products"
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          aria-label="Export products CSV"
          className="min-h-[44px] px-3 inline-flex items-center gap-1 rounded-xl border border-orange-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-orange-800 dark:text-orange-300"
        >
          <Download className="w-4 h-4" />
          {t(lang, 'exportCsv')}
        </button>
        <button
          type="button"
          onClick={() => openAddForm()}
          aria-label="Add New Product"
          className="min-h-[44px] px-3 inline-flex items-center gap-1 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold active:scale-95 transition"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </div>

      {/* Stock Filter Tabs + Category Select */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800">
          {(
            [
              { id: 'all', label: t(lang, 'all') },
              { id: 'low', label: t(lang, 'lowStock') },
              { id: 'out', label: t(lang, 'outOfStock') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStockFilter(tab.id)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition ${
                stockFilter === tab.id
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'text-orange-900/75 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[38px] max-w-[140px] px-2.5 rounded-xl border border-orange-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          {categoriesAvailable.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Product Count */}
      <div className="text-xs text-slate-500 dark:text-slate-400">
        Showing {filteredProducts.length} of {products.length} products
      </div>

      {/* Vertical Product Cards */}
      <div className="space-y-2.5">
        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {t(lang, 'noItems')}
          </div>
        ) : (
          filteredProducts.map((p) => {
            const isOut = p.stock === 0;
            const isLow = p.stock > 0 && p.stock <= p.minStock;
            return (
              <div
                key={p.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-2.5 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  {p.imageData ? (
                    <img
                      src={p.imageData}
                      alt={p.nameEn}
                      className="w-12 h-12 rounded-xl object-cover border border-orange-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-orange-100 dark:bg-orange-950/50 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
                      <Package className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-50 leading-snug">
                      {p.nameEn}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {p.nameBn}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                      {p.barcode} · {p.category}
                    </div>
                  </div>
                </div>

                {/* Prices & Stock Row */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-orange-100 dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Selling / W.Sale</div>
                    <div className="font-mono-num font-bold text-slate-900 dark:text-slate-50">
                      {formatINR(p.sellingPrice)} / {formatINR(p.wholesalePrice)}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Purchase</div>
                    <div className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                      {canSeePurchasePrice ? formatINR(p.purchasePrice) : 'Hidden'}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Stock</div>
                    <div
                      className={`font-mono-num font-bold ${
                        isOut
                          ? 'text-rose-700 dark:text-rose-400'
                          : isLow
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {p.stock} {p.unit}
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center gap-1.5 pt-1">
                  {onGenerateProductQr && (
                    <button
                      type="button"
                      onClick={() => onGenerateProductQr(p)}
                      aria-label={`Generate QR code for ${p.nameEn}`}
                      className="flex-1 min-h-[40px] px-2 inline-flex items-center justify-center gap-1 rounded-xl bg-orange-100 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border border-orange-200/80 dark:border-orange-900/70 text-xs font-bold active:scale-95 transition"
                    >
                      <QrCode className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t(lang, 'generateQr')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLabelProduct(p)}
                    aria-label={`Print barcode label for ${p.nameEn}`}
                    className="flex-1 min-h-[40px] px-2 inline-flex items-center justify-center gap-1 rounded-xl bg-orange-50/80 dark:bg-slate-800 border border-orange-200/60 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold active:scale-95 transition"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t(lang, 'printLabel')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(p)}
                    aria-label={`Edit ${p.nameEn}`}
                    className="min-h-[40px] min-w-[40px] px-2.5 inline-flex items-center justify-center gap-1 rounded-xl border border-orange-200/80 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(p)}
                    aria-label={`Delete ${p.nameEn}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Product Bottom Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Product' : 'Add New Product'}
        subtitle="Enter product details and generate a scannable EAN-13 barcode"
      >
        <form id="product-form" onSubmit={handleSubmit} className="space-y-3.5">
          {formError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs font-medium text-rose-800 dark:text-rose-200">
              {formError}
            </div>
          )}

          {/* Product Name EN */}
          <div>
            <label htmlFor="prod-name-en" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Product Name (EN) *
            </label>
            <input
              id="prod-name-en"
              type="text"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g. Miniket Rice 5kg"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Bengali Name */}
          <div>
            <label htmlFor="prod-name-bn" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Bengali Name (বাংলা নাম)
            </label>
            <input
              id="prod-name-bn"
              type="text"
              value={nameBn}
              onChange={(e) => setNameBn(e.target.value)}
              placeholder="যেমন: মিনিকেট চাল ৫ কেজি"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Barcode + Gen button + Live EAN-13 Preview */}
          <div>
            <label htmlFor="prod-barcode" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              EAN-13 Barcode (Indian 890 prefix)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="prod-barcode"
                type="text"
                inputMode="numeric"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value.replace(/\D/g, '').slice(0, 13))}
                placeholder="890..."
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setBarcode(generateIndianEan13())}
                className="min-h-[44px] px-3.5 inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold active:scale-95 transition"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Gen
              </button>
            </div>
            <div className="mt-2 flex justify-center">
              <Ean13Barcode code={barcode} height={44} moduleWidth={1.7} />
            </div>
          </div>

          {/* Prices */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="prod-purchase" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Purchase (₹) *
              </label>
              <input
                id="prod-purchase"
                type="number"
                step="0.01"
                min={0}
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="prod-selling" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Selling (₹) *
              </label>
              <input
                id="prod-selling"
                type="number"
                step="0.01"
                min={0}
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="prod-wholesale" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Wholesale (₹)
              </label>
              <input
                id="prod-wholesale"
                type="number"
                step="0.01"
                min={0}
                value={wholesalePrice}
                onChange={(e) => setWholesalePrice(e.target.value)}
                className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Stock & Min Stock */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="prod-stock" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Current Stock *
              </label>
              <input
                id="prod-stock"
                type="number"
                min={0}
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="prod-min-stock" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Low Stock Alert At
              </label>
              <input
                id="prod-min-stock"
                type="number"
                min={1}
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Category & Unit */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="prod-category" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                id="prod-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-unit" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Unit
              </label>
              <select
                id="prod-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Camera / Gallery Photo Upload */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Product Photo (Camera / Gallery)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <div className="flex items-center gap-3">
              {imageData && (
                <img
                  src={imageData}
                  alt="Preview"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                />
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] px-3.5 inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <Camera className="w-4 h-4" />
                {imageData ? 'Change Photo' : 'Upload / Capture Photo'}
              </button>
              {imageData && (
                <button
                  type="button"
                  onClick={() => setImageData(undefined)}
                  className="text-xs font-semibold text-rose-600"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <div className="pt-2 flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold"
            >
              {editingId ? 'Save Changes' : 'Save Product'}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[46px] px-4 rounded-xl bg-orange-50 dark:bg-slate-800 text-orange-900 dark:text-slate-100 border border-orange-200/70 dark:border-slate-700 text-sm font-semibold"
            >
              {t(lang, 'cancel')}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Delete Product Confirmation Sheet */}
      <BottomSheet
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Product"
        subtitle={deleteTarget ? deleteTarget.nameEn : ''}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-3">
              <AlertTriangle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-900 dark:text-rose-200">
                Permanently remove <strong>{deleteTarget.nameEn}</strong> (Current stock:{' '}
                <strong>{deleteTarget.stock} {deleteTarget.unit}</strong>)? This action is recorded in the Audit Log.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteProduct(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-bold"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Printable Barcode Sticker Modal */}
      <BarcodeLabelModal
        product={labelProduct}
        settings={settings}
        onClose={() => setLabelProduct(null)}
      />
    </div>
  );
};
