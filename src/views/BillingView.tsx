import React, { useMemo, useState } from 'react';
import {
  Search,
  ScanBarcode,
  Plus,
  Minus,
  Trash2,
  RotateCcw,
  User,
  Store,
  Tag,
  CreditCard,
  Banknote,
  QrCode,
  SplitSquareHorizontal,
  BookOpen,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  Bill,
  CartItem,
  Language,
  PaymentMode,
  PosAppState,
  PriceMode,
  Product,
  UpiProvider,
} from '../types';
import {
  calculateCartTotals,
  calculateCashChange,
  calculateSplitFromCash,
  calculateSplitFromOnline,
  formatINR,
  roundCurrency,
} from '../utils/billing';
import { t } from '../utils/i18n';
import { BottomSheet } from '../components/BottomSheet';
import { UpiQrCard } from '../components/UpiQrCard';

export interface BillingCheckoutPayload {
  invoiceNumber: string;
  priceMode: PriceMode;
  partyType: 'walkin' | 'customer' | 'retailer';
  partyId?: string;
  partyName: string;
  items: CartItem[];
  gstEnabled: boolean;
  gstRate: number;
  paymentMode: PaymentMode;
  cashPaid: number;
  onlinePaid: number;
  udhaarAdded: number;
  changeReturned: number;
  upiProvider?: UpiProvider;
  utrReference?: string;
}

interface BillingViewProps {
  state: PosAppState;
  lang: Language;
  cart: CartItem[];
  priceMode: PriceMode;
  selectedPartyType: 'walkin' | 'customer' | 'retailer';
  selectedPartyId: string;
  onChangeCart: (cart: CartItem[]) => void;
  onChangePriceMode: (mode: PriceMode) => void;
  onChangeParty: (type: 'walkin' | 'customer' | 'retailer', id: string) => void;
  onResetBill: () => void;
  onOpenScanner: () => void;
  onCompleteCheckout: (payload: BillingCheckoutPayload) => Bill;
}

export const BillingView: React.FC<BillingViewProps> = ({
  state,
  lang,
  cart,
  priceMode,
  selectedPartyType,
  selectedPartyId,
  onChangeCart,
  onChangePriceMode,
  onChangeParty,
  onResetBill,
  onOpenScanner,
  onCompleteCheckout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [gstEnabled, setGstEnabled] = useState(false);
  const [partySheetOpen, setPartySheetOpen] = useState(false);
  const [paymentSheetOpen, setPaymentSheetOpen] = useState(false);

  // Payment sheet local states
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [upiProvider, setUpiProvider] = useState<UpiProvider>('Paytm');
  const [cashReceivedStr, setCashReceivedStr] = useState('');
  const [splitCashStr, setSplitCashStr] = useState('');
  const [splitOnlineStr, setSplitOnlineStr] = useState('');
  const [utrRef, setUtrRef] = useState('');
  const [paymentError, setPaymentError] = useState('');

  const invoiceNumber = `INV-${state.nextInvoiceSeq}`;
  const nowStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  const activePartyName = useMemo(() => {
    if (selectedPartyType === 'customer' && selectedPartyId) {
      return state.customers.find((c) => c.id === selectedPartyId)?.name || t(lang, 'walkInCustomer');
    }
    if (selectedPartyType === 'retailer' && selectedPartyId) {
      return state.retailers.find((r) => r.id === selectedPartyId)?.businessName || t(lang, 'walkInCustomer');
    }
    return t(lang, 'walkInCustomer');
  }, [selectedPartyType, selectedPartyId, state.customers, state.retailers, lang]);

  const totals = useMemo(
    () => calculateCartTotals(cart, state.offers, gstEnabled, state.settings.defaultGstRate),
    [cart, state.offers, gstEnabled, state.settings.defaultGstRate]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return state.products.slice(0, 6);
    return state.products
      .filter(
        (p) =>
          p.nameEn.toLowerCase().includes(q) ||
          p.nameBn.toLowerCase().includes(q) ||
          p.barcode.includes(q) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [searchQuery, state.products]);

  const addProductToCart = (product: Product) => {
    if (product.stock <= 0) return;
    const unitPrice = priceMode === 'wholesale' ? product.wholesalePrice : product.sellingPrice;
    const existing = cart.find((c) => c.productId === product.id);
    if (existing) {
      const nextQty = Math.min(product.stock, existing.qty + 1);
      onChangeCart(
        cart.map((c) => (c.productId === product.id ? { ...c, qty: nextQty, unitPrice } : c))
      );
    } else {
      onChangeCart([
        ...cart,
        {
          productId: product.id,
          nameEn: product.nameEn,
          nameBn: product.nameBn,
          barcode: product.barcode,
          unit: product.unit,
          qty: 1,
          unitPrice,
          purchasePrice: product.purchasePrice,
          itemDiscount: 0,
        },
      ]);
    }
    setSearchQuery('');
  };

  const updateCartQty = (productId: string, delta: number) => {
    const prod = state.products.find((p) => p.id === productId);
    const maxStock = prod ? prod.stock : 9999;
    onChangeCart(
      cart
        .map((item) => {
          if (item.productId !== productId) return item;
          const next = Math.min(maxStock, item.qty + delta);
          return { ...item, qty: next };
        })
        .filter((item) => item.qty > 0)
    );
  };

  const updateItemDiscount = (productId: string, val: string) => {
    const num = Math.max(0, Number(val) || 0);
    onChangeCart(
      cart.map((item) => (item.productId === productId ? { ...item, itemDiscount: num } : item))
    );
  };

  const removeCartItem = (productId: string) => {
    onChangeCart(cart.filter((item) => item.productId !== productId));
  };

  const handleTogglePriceMode = (nextMode: PriceMode) => {
    onChangePriceMode(nextMode);
    // Re-price existing cart items cleanly
    onChangeCart(
      cart.map((item) => {
        const prod = state.products.find((p) => p.id === item.productId);
        if (!prod) return item;
        return {
          ...item,
          unitPrice: nextMode === 'wholesale' ? prod.wholesalePrice : prod.sellingPrice,
        };
      })
    );
  };

  const openPaymentSheet = () => {
    if (cart.length === 0) return;
    setPaymentError('');
    setPaymentMode('Cash');
    setUpiProvider('Paytm');
    setCashReceivedStr(String(totals.grandTotal));
    const halfCash = Math.floor(totals.grandTotal / 2);
    const split = calculateSplitFromCash(totals.grandTotal, halfCash);
    setSplitCashStr(String(split.cashPaid));
    setSplitOnlineStr(String(split.onlinePaid));
    setUtrRef('');
    setPaymentSheetOpen(true);
  };

  const handleSelectPaymentMode = (mode: PaymentMode) => {
    setPaymentMode(mode);
    setPaymentError('');
    if (mode === 'Paytm') setUpiProvider('Paytm');
    if (mode === 'Slice') setUpiProvider('Slice');
    if (mode === 'Cash') {
      setCashReceivedStr(String(totals.grandTotal));
    }
    if (mode === 'Split') {
      const cashHalf = Math.floor(totals.grandTotal / 2);
      const calc = calculateSplitFromCash(totals.grandTotal, cashHalf);
      setSplitCashStr(String(calc.cashPaid));
      setSplitOnlineStr(String(calc.onlinePaid));
    }
  };

  const handleSplitCashChange = (val: string) => {
    setSplitCashStr(val);
    const num = val === '' ? 0 : Number(val);
    if (!Number.isNaN(num)) {
      const calc = calculateSplitFromCash(totals.grandTotal, num);
      setSplitOnlineStr(String(calc.onlinePaid));
    }
  };

  const handleSplitOnlineChange = (val: string) => {
    setSplitOnlineStr(val);
    const num = val === '' ? 0 : Number(val);
    if (!Number.isNaN(num)) {
      const calc = calculateSplitFromOnline(totals.grandTotal, num);
      setSplitCashStr(String(calc.cashPaid));
    }
  };

  const cashReceivedNum = Number(cashReceivedStr) || 0;
  const cashChange = calculateCashChange(totals.grandTotal, cashReceivedNum);

  const splitCashNum = Math.max(0, roundCurrency(Number(splitCashStr) || 0));
  const splitOnlineNum = Math.max(0, roundCurrency(Number(splitOnlineStr) || 0));
  const splitTotalTendered = roundCurrency(splitCashNum + splitOnlineNum);
  const splitChange =
    splitTotalTendered > totals.grandTotal
      ? roundCurrency(splitTotalTendered - totals.grandTotal)
      : 0;
  const splitShortfall =
    splitTotalTendered < totals.grandTotal
      ? roundCurrency(totals.grandTotal - splitTotalTendered)
      : 0;

  const handleConfirmPayment = () => {
    setPaymentError('');

    if (paymentMode === 'Cash') {
      if (cashReceivedNum < totals.grandTotal) {
        setPaymentError(`Cash received must be at least ${formatINR(totals.grandTotal)}.`);
        return;
      }
      onCompleteCheckout({
        invoiceNumber,
        priceMode,
        partyType: selectedPartyType,
        partyId: selectedPartyId || undefined,
        partyName: activePartyName,
        items: cart,
        gstEnabled,
        gstRate: state.settings.defaultGstRate,
        paymentMode: 'Cash',
        cashPaid: totals.grandTotal,
        onlinePaid: 0,
        udhaarAdded: 0,
        changeReturned: cashChange,
      });
      setPaymentSheetOpen(false);
      return;
    }

    if (paymentMode === 'Paytm' || paymentMode === 'Slice' || paymentMode === 'UPI') {
      const provider: UpiProvider =
        paymentMode === 'Paytm' ? 'Paytm' : paymentMode === 'Slice' ? 'Slice' : upiProvider;
      onCompleteCheckout({
        invoiceNumber,
        priceMode,
        partyType: selectedPartyType,
        partyId: selectedPartyId || undefined,
        partyName: activePartyName,
        items: cart,
        gstEnabled,
        gstRate: state.settings.defaultGstRate,
        paymentMode,
        cashPaid: 0,
        onlinePaid: totals.grandTotal,
        udhaarAdded: 0,
        changeReturned: 0,
        upiProvider: provider,
        utrReference: utrRef.trim() || undefined,
      });
      setPaymentSheetOpen(false);
      return;
    }

    if (paymentMode === 'Split') {
      if (splitShortfall > 0.01) {
        setPaymentError(`Split payment is short by ${formatINR(splitShortfall)}.`);
        return;
      }
      const netCashCollected = roundCurrency(Math.max(0, splitCashNum - splitChange));
      onCompleteCheckout({
        invoiceNumber,
        priceMode,
        partyType: selectedPartyType,
        partyId: selectedPartyId || undefined,
        partyName: activePartyName,
        items: cart,
        gstEnabled,
        gstRate: state.settings.defaultGstRate,
        paymentMode: 'Split',
        cashPaid: netCashCollected,
        onlinePaid: splitOnlineNum,
        udhaarAdded: 0,
        changeReturned: splitChange,
        upiProvider: splitOnlineNum > 0 ? upiProvider : undefined,
        utrReference: splitOnlineNum > 0 ? utrRef.trim() || undefined : undefined,
      });
      setPaymentSheetOpen(false);
      return;
    }

    if (paymentMode === 'Udhaar') {
      if (selectedPartyType === 'walkin' || !selectedPartyId) {
        setPaymentError(t(lang, 'udhaarNote'));
        return;
      }
      onCompleteCheckout({
        invoiceNumber,
        priceMode,
        partyType: selectedPartyType,
        partyId: selectedPartyId,
        partyName: activePartyName,
        items: cart,
        gstEnabled,
        gstRate: state.settings.defaultGstRate,
        paymentMode: 'Udhaar',
        cashPaid: 0,
        onlinePaid: 0,
        udhaarAdded: totals.grandTotal,
        changeReturned: 0,
      });
      setPaymentSheetOpen(false);
    }
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-116px)]">
      {/* Top Bill Controls */}
      <div className="px-3.5 pt-3 pb-2.5 space-y-2.5 bg-white dark:bg-slate-900 border-b border-orange-200/70 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-mono-num font-bold text-slate-900 dark:text-slate-50">
              {invoiceNumber}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{nowStr}</div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Retail / Wholesale toggle */}
            <div className="flex items-center p-0.5 rounded-xl bg-orange-100/80 dark:bg-slate-800 border border-orange-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => handleTogglePriceMode('retail')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                  priceMode === 'retail'
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'text-orange-900/75 dark:text-slate-400'
                }`}
              >
                {t(lang, 'retail')}
              </button>
              <button
                type="button"
                onClick={() => handleTogglePriceMode('wholesale')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                  priceMode === 'wholesale'
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'text-orange-900/75 dark:text-slate-400'
                }`}
              >
                {t(lang, 'wholesale')}
              </button>
            </div>

            <button
              type="button"
              onClick={onResetBill}
              aria-label="Start New Bill"
              title="New Bill"
              className="min-h-[38px] px-2.5 inline-flex items-center gap-1 rounded-xl border border-orange-200/80 dark:border-slate-700 text-xs font-semibold text-orange-800 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New
            </button>
          </div>
        </div>

        {/* Party Selector */}
        <button
          type="button"
          onClick={() => setPartySheetOpen(true)}
          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-orange-50/70 dark:bg-slate-950 border border-orange-200/70 dark:border-slate-800 flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            {selectedPartyType === 'retailer' ? (
              <Store className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
            ) : (
              <User className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activePartyName}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {selectedPartyType === 'walkin'
                  ? 'Tap to select Customer or Retailer'
                  : selectedPartyType === 'retailer'
                  ? 'Wholesale Retailer Account'
                  : 'Registered Customer Account'}
              </div>
            </div>
          </div>
          <span className="text-xs font-semibold text-orange-600 dark:text-orange-400 shrink-0">
            Change
          </span>
        </button>

        {/* Product Search + Camera Scanner Shortcut */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  const exactBarcode = state.products.find(
                    (p) => p.barcode === searchQuery.trim()
                  );
                  if (exactBarcode) {
                    addProductToCart(exactBarcode);
                  } else if (filteredProducts.length > 0) {
                    addProductToCart(filteredProducts[0]);
                  }
                }
              }}
              placeholder={t(lang, 'searchProductPlaceholder')}
              aria-label="Search product by name or barcode"
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-400"
            />
          </div>
          <button
            type="button"
            onClick={onOpenScanner}
            aria-label="Open Camera Barcode Scanner"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-orange-500 hover:bg-orange-600 text-white active:scale-95 transition"
          >
            <ScanBarcode className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Search Results / Tap-to-Add Strip */}
        <div className="space-y-1.5 max-h-44 overflow-y-auto">
          {filteredProducts.map((p) => {
            const rate = priceMode === 'wholesale' ? p.wholesalePrice : p.sellingPrice;
            const out = p.stock <= 0;
            return (
              <button
                key={p.id}
                type="button"
                disabled={out}
                onClick={() => addProductToCart(p)}
                className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                  out
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/40 opacity-55 cursor-not-allowed'
                    : 'border-orange-200/70 dark:border-slate-800 bg-orange-50/40 dark:bg-slate-950/60 hover:border-orange-400 active:scale-[0.99]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {p.nameEn}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {p.nameBn} · Stock {p.stock} {p.unit}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold font-mono-num text-orange-700 dark:text-orange-400">
                    {formatINR(rate)}
                  </span>
                  <span className="w-7 h-7 rounded-lg bg-orange-500 text-white flex items-center justify-center">
                    <Plus className="w-4 h-4" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Vertical Cart Item Cards */}
      <div className="flex-1 px-3.5 py-3 space-y-2.5 pb-52">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold text-slate-500 dark:text-slate-400">
            Cart Items ({totals.totalQty})
          </h2>
          {totals.appliedOffers.length > 0 && (
            <span className="text-[11px] font-semibold text-orange-700 dark:text-orange-400 inline-flex items-center gap-1">
              <Tag className="w-3.5 h-3.5" />
              {totals.appliedOffers.length} offer active
            </span>
          )}
        </div>

        {cart.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t(lang, 'cartEmpty')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap any product above or open the scanner icon.
            </p>
          </div>
        ) : (
          cart.map((item) => {
            const lineTotal = Math.max(0, item.qty * item.unitPrice - item.itemDiscount);
            return (
              <div
                key={item.productId}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-50 leading-snug">
                      {item.nameEn}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.nameBn} · {formatINR(item.unitPrice)} / {item.unit}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCartItem(item.productId)}
                    aria-label={`Remove ${item.nameEn} from cart`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-orange-100 dark:border-slate-800">
                  {/* +/- Qty controls */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, -1)}
                      aria-label={`Decrease quantity of ${item.nameEn}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-orange-100/80 dark:bg-slate-800 text-orange-800 dark:text-slate-100 active:scale-95 transition"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center text-sm font-bold font-mono-num text-slate-900 dark:text-slate-50">
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, 1)}
                      aria-label={`Increase quantity of ${item.nameEn}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-orange-500 hover:bg-orange-600 text-white active:scale-95 transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Item-wise flat discount */}
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`disc-${item.productId}`}
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                    >
                      Disc ₹
                    </label>
                    <input
                      id={`disc-${item.productId}`}
                      type="number"
                      min={0}
                      value={item.itemDiscount || ''}
                      onChange={(e) => updateItemDiscount(item.productId, e.target.value)}
                      placeholder="0"
                      className="w-16 min-h-[38px] px-2 rounded-lg border border-orange-200 dark:border-slate-700 bg-orange-50/40 dark:bg-slate-950 text-xs font-mono-num font-semibold text-right text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="text-right">
                    <div className="text-sm font-extrabold font-mono-num text-slate-900 dark:text-slate-50">
                      {formatINR(lineTotal)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Sticky Bottom Billing Summary Panel */}
      <div className="fixed bottom-[60px] left-1/2 -translate-x-1/2 w-full max-w-[430px] z-30 bg-white dark:bg-slate-900 border-t border-orange-200/80 dark:border-slate-800 px-3.5 py-3 shadow-[0_-8px_24px_rgba(249,115,22,0.08)]">
        <div className="space-y-1 text-xs mb-2.5">
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
            <span>{t(lang, 'subtotal')}</span>
            <span className="font-mono-num font-semibold">{formatINR(totals.subtotal)}</span>
          </div>

          {(totals.itemDiscountTotal > 0 || totals.offerDiscountTotal > 0) && (
            <div className="flex items-center justify-between text-orange-700 dark:text-orange-400">
              <span>
                {totals.appliedOffers.length > 0
                  ? `${t(lang, 'offersApplied')} (${totals.appliedOffers.map((o) => o.title).join(', ')})`
                  : t(lang, 'discounts')}
              </span>
              <span className="font-mono-num font-semibold">
                -{formatINR(totals.itemDiscountTotal + totals.offerDiscountTotal)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={gstEnabled}
                onChange={(e) => setGstEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-orange-500"
              />
              <span>
                {t(lang, 'gstToggle')} ({state.settings.defaultGstRate}%)
              </span>
            </label>
            <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
              {formatINR(totals.gstAmount)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'grandTotal')}
            </div>
            <div className="text-xl font-extrabold font-mono-num text-slate-900 dark:text-white leading-tight">
              {formatINR(totals.grandTotal)}
            </div>
          </div>
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={openPaymentSheet}
            className="flex-1 min-h-[48px] rounded-2xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 font-bold text-sm px-4 active:scale-[0.98] transition"
          >
            {t(lang, 'proceedToPayment')}
          </button>
        </div>
      </div>

      {/* Party Selector Bottom Sheet */}
      <BottomSheet
        open={partySheetOpen}
        onClose={() => setPartySheetOpen(false)}
        title="Select Customer or Retailer"
        subtitle="Walk-in, regular customer, or wholesale retailer"
      >
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              onChangeParty('walkin', '');
              setPartySheetOpen(false);
            }}
            className={`w-full p-3 rounded-xl border text-left flex items-center justify-between ${
              selectedPartyType === 'walkin'
                ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40'
                : 'border-orange-200/70 dark:border-slate-800'
            }`}
          >
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {t(lang, 'walkInCustomer')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Cash / UPI counter sale
              </div>
            </div>
            {selectedPartyType === 'walkin' && <CheckCircle2 className="w-5 h-5 text-orange-600" />}
          </button>

          <div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
              Registered Customers ({state.customers.length})
            </div>
            <div className="space-y-2">
              {state.customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onChangeParty('customer', c.id);
                    handleTogglePriceMode('retail');
                    setPartySheetOpen(false);
                  }}
                  className={`w-full p-3 rounded-xl border text-left flex items-center justify-between ${
                    selectedPartyType === 'customer' && selectedPartyId === c.id
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40'
                      : 'border-orange-200/70 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-50">{c.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {c.mobile} · {c.address}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-mono-num font-bold text-rose-700 dark:text-rose-400">
                      Due {formatINR(c.dueBalance)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
              Wholesale Retailers ({state.retailers.length})
            </div>
            <div className="space-y-2">
              {state.retailers.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onChangeParty('retailer', r.id);
                    handleTogglePriceMode('wholesale');
                    setPartySheetOpen(false);
                  }}
                  className={`w-full p-3 rounded-xl border text-left flex items-center justify-between ${
                    selectedPartyType === 'retailer' && selectedPartyId === r.id
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40'
                      : 'border-orange-200/70 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {r.businessName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {r.priceTier} · {r.mobile}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-mono-num font-bold text-rose-700 dark:text-rose-400">
                      Due {formatINR(r.dueBalance)}
                    </div>
                    <div className="text-[10px] text-slate-500">Switches to Wholesale</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Complete Payment Bottom Sheet */}
      <BottomSheet
        open={paymentSheetOpen}
        onClose={() => setPaymentSheetOpen(false)}
        title={t(lang, 'paymentTitle')}
        subtitle={`${invoiceNumber} · Payable ${formatINR(totals.grandTotal)} · ${activePartyName}`}
        footer={
          <div className="space-y-2">
            {paymentError && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs font-medium text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{paymentError}</span>
              </div>
            )}
            <button
              type="button"
              onClick={handleConfirmPayment}
              className="w-full min-h-[48px] rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm active:scale-[0.98] transition"
            >
              {t(lang, 'confirmPayment')} · {formatINR(totals.grandTotal)}
            </button>
          </div>
        }
      >
        {/* 6 Payment Mode Selector Grid */}
        <div>
          <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
            Select Payment Mode
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { mode: 'Cash', icon: Banknote, label: 'Cash' },
                { mode: 'UPI', icon: QrCode, label: 'UPI' },
                { mode: 'Paytm', icon: CreditCard, label: 'Paytm' },
                { mode: 'Slice', icon: CreditCard, label: 'Slice' },
                { mode: 'Split', icon: SplitSquareHorizontal, label: 'Split' },
                { mode: 'Udhaar', icon: BookOpen, label: 'Udhaar' },
              ] as const
            ).map(({ mode, icon: Icon, label }) => {
              const active = paymentMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleSelectPaymentMode(mode)}
                  className={`min-h-[52px] rounded-xl border flex flex-col items-center justify-center gap-1 text-xs font-bold transition ${
                    active
                      ? 'border-orange-500 bg-orange-500 text-white shadow-xs'
                      : 'border-orange-200/70 dark:border-slate-800 bg-orange-50/40 dark:bg-slate-950 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* CASH MODE */}
        {paymentMode === 'Cash' && (
          <div className="space-y-3 rounded-2xl border border-orange-200/70 dark:border-slate-800 p-3.5 bg-orange-50/40 dark:bg-slate-950">
            <div>
              <label
                htmlFor="cash-received-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t(lang, 'cashReceived')}
              </label>
              <input
                id="cash-received-input"
                type="number"
                inputMode="decimal"
                min={0}
                value={cashReceivedStr}
                onChange={(e) => setCashReceivedStr(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-lg font-extrabold font-mono-num text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[totals.grandTotal, Math.ceil(totals.grandTotal / 50) * 50, Math.ceil(totals.grandTotal / 100) * 100, 500, 1000]
                .filter((v, idx, arr) => v >= totals.grandTotal && arr.indexOf(v) === idx)
                .slice(0, 4)
                .map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCashReceivedStr(String(amt))}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-orange-200 dark:border-slate-700 text-xs font-mono-num font-bold text-orange-800 dark:text-orange-300"
                  >
                    {formatINR(amt)}
                  </button>
                ))}
            </div>

            <div className="flex items-center justify-between rounded-xl bg-orange-100 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900 px-3.5 py-2.5">
              <span className="text-xs font-bold text-orange-900 dark:text-orange-200">
                {t(lang, 'changeToReturn')}
              </span>
              <span className="text-lg font-extrabold font-mono-num text-orange-800 dark:text-orange-300">
                {formatINR(cashChange)}
              </span>
            </div>
          </div>
        )}

        {/* PAYTM / SLICE / UPI MODES */}
        {(paymentMode === 'Paytm' || paymentMode === 'Slice' || paymentMode === 'UPI') && (
          <div className="space-y-3">
            {paymentMode === 'UPI' && (
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-800">
                {(['Paytm', 'Slice'] as UpiProvider[]).map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => setUpiProvider(prov)}
                    className={`flex-1 min-h-[40px] rounded-lg text-xs font-bold transition ${
                      upiProvider === prov
                        ? 'bg-orange-500 text-white shadow-xs'
                        : 'text-orange-900/75 dark:text-slate-400'
                    }`}
                  >
                    {prov} QR
                  </button>
                ))}
              </div>
            )}

            <UpiQrCard
              provider={
                paymentMode === 'Paytm' ? 'Paytm' : paymentMode === 'Slice' ? 'Slice' : upiProvider
              }
              amount={totals.grandTotal}
              invoiceNumber={invoiceNumber}
              storeName={state.settings.storeName}
              customPaytmUpi={state.settings.paytmUpiId}
              customSliceUpi={state.settings.sliceUpiId}
              lang={lang}
            />

            <div>
              <label
                htmlFor="upi-utr-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t(lang, 'utrReference')} (Optional)
              </label>
              <input
                id="upi-utr-input"
                type="text"
                value={utrRef}
                onChange={(e) => setUtrRef(e.target.value)}
                placeholder="Enter 12-digit UTR / Ref number"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        )}

        {/* AUTOMATIC BIDIRECTIONAL SPLIT PAYMENT MODE */}
        {paymentMode === 'Split' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="split-cash-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t(lang, 'cashPaid')}
                </label>
                <input
                  id="split-cash-input"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={splitCashStr}
                  onChange={(e) => handleSplitCashChange(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base font-extrabold font-mono-num text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="split-online-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t(lang, 'onlinePaid')}
                </label>
                <input
                  id="split-online-input"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={splitOnlineStr}
                  onChange={(e) => handleSplitOnlineChange(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base font-extrabold font-mono-num text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Live Split Summary Box */}
            <div className="rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-3.5 py-2.5 space-y-1">
              <div className="text-xs font-bold font-mono-num flex items-center justify-between">
                <span>
                  {t(lang, 'takeCash')}: {formatINR(splitCashNum)} | {t(lang, 'takeOnline')}:{' '}
                  {formatINR(splitOnlineNum)}
                </span>
              </div>
              {splitChange > 0 && (
                <div className="text-xs text-emerald-300 font-semibold font-mono-num">
                  {t(lang, 'changeToReturn')}: {formatINR(splitChange)}
                </div>
              )}
              {splitShortfall > 0 && (
                <div className="text-xs text-amber-300 font-semibold font-mono-num">
                  Remaining to cover: {formatINR(splitShortfall)}
                </div>
              )}
            </div>

            {/* Dynamic QR for exact Online/UPI split amount whenever > 0 */}
            {splitOnlineNum > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-800">
                  {(['Paytm', 'Slice'] as UpiProvider[]).map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => setUpiProvider(prov)}
                      className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold transition ${
                        upiProvider === prov
                          ? 'bg-orange-500 text-white shadow-xs'
                          : 'text-orange-900/75 dark:text-slate-400'
                      }`}
                    >
                      {prov} QR ({formatINR(splitOnlineNum)})
                    </button>
                  ))}
                </div>

                <UpiQrCard
                  provider={upiProvider}
                  amount={splitOnlineNum}
                  invoiceNumber={invoiceNumber}
                  storeName={state.settings.storeName}
                  customPaytmUpi={state.settings.paytmUpiId}
                  customSliceUpi={state.settings.sliceUpiId}
                  lang={lang}
                  compact
                />

                <div>
                  <label
                    htmlFor="split-utr-input"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {t(lang, 'utrReference')} (Optional)
                  </label>
                  <input
                    id="split-utr-input"
                    type="text"
                    value={utrRef}
                    onChange={(e) => setUtrRef(e.target.value)}
                    placeholder="Enter UTR for online portion"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* UDHAAR MODE */}
        {paymentMode === 'Udhaar' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50 dark:bg-slate-950 space-y-2.5">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Credit Account: {activePartyName}
            </div>
            {selectedPartyType === 'walkin' ? (
              <div className="space-y-2">
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {t(lang, 'udhaarNote')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentSheetOpen(false);
                    setPartySheetOpen(true);
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold"
                >
                  Select Customer / Retailer
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Full bill amount <strong className="font-mono-num">{formatINR(totals.grandTotal)}</strong> will be added to{' '}
                <strong>{activePartyName}</strong>&apos;s Udhaar Khata ledger.
              </p>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
