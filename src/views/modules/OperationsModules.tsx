import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Flag,
  Receipt,
  Search,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import {
  Bill,
  ExpenseRecord,
  Offer,
  PosAppState,
  PurchaseItem,
  ReturnRecord,
} from '../../types';
import { formatINR } from '../../utils/billing';
import { BottomSheet } from '../../components/BottomSheet';

export interface OperationsActions {
  onAdjustStock: (params: {
    productId: string;
    type: 'stock_in' | 'stock_out' | 'damaged';
    qty: number;
    reason: string;
  }) => void;
  onCreatePurchase: (params: {
    supplierId: string;
    items: PurchaseItem[];
    paidAmount: number;
    paymentMode: 'Cash' | 'UPI' | 'Credit';
    notes: string;
  }) => void;
  onUpdateUpiVerification: (billId: string, status: 'Verified' | 'Flagged' | 'Pending', utr?: string) => void;
  onViewReceipt: (bill: Bill) => void;
  onSaveOffer: (offer: Omit<Offer, 'id'>) => void;
  onToggleOffer: (offerId: string) => void;
  onDeleteOffer: (offerId: string) => void;
  onUpdateCashRegister: (openingCash: number, closingCounted?: number) => void;
  onAddExpense: (exp: Omit<ExpenseRecord, 'id' | 'date'>) => void;
  onDeleteExpense: (expenseId: string) => void;
  onProcessReturn: (ret: Omit<ReturnRecord, 'id' | 'date'>) => void;
}

interface OperationsModulesProps {
  mode: 'inventory' | 'purchase' | 'payments' | 'offers' | 'cash_expenses' | 'returns';
  state: PosAppState;
  actions: OperationsActions;
}

export const OperationsModules: React.FC<OperationsModulesProps> = ({ mode, state, actions }) => {
  // Inventory adjustment state
  const [adjProductId, setAdjProductId] = useState(state.products[0]?.id || '');
  const [adjType, setAdjType] = useState<'stock_in' | 'stock_out' | 'damaged'>('stock_in');
  const [adjQty, setAdjQty] = useState('5');
  const [adjReason, setAdjReason] = useState('');
  const [confirmAdjOpen, setConfirmAdjOpen] = useState(false);

  // Purchase entry state
  const [purSupplierId, setPurSupplierId] = useState(state.suppliers[0]?.id || '');
  const [purProdId, setPurProdId] = useState(state.products[0]?.id || '');
  const [purQty, setPurQty] = useState('10');
  const [purRate, setPurRate] = useState(String(state.products[0]?.purchasePrice || 0));
  const [purItems, setPurItems] = useState<PurchaseItem[]>([]);
  const [purPayMode, setPurPayMode] = useState<'Cash' | 'UPI' | 'Credit'>('Credit');
  const [purPaidStr, setPurPaidStr] = useState('0');
  const [purNotes, setPurNotes] = useState('');

  // Payments filter
  const [payFilter, setPayFilter] = useState<'all' | 'pending' | 'verified'>('all');

  // Offers form
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerTitle, setOfferTitle] = useState('');
  const [offerType, setOfferType] = useState<Offer['type']>('percentage');
  const [offerValue, setOfferValue] = useState('5');
  const [offerMinBill, setOfferMinBill] = useState('500');
  const [offerProdId, setOfferProdId] = useState('');
  const [offerDesc, setOfferDesc] = useState('');

  // Cash & Expenses
  const [openingCashInput, setOpeningCashInput] = useState(String(state.cashRegister.openingCash));
  const [closingCashInput, setClosingCashInput] = useState(
    state.cashRegister.closingCountedCash !== undefined ? String(state.cashRegister.closingCountedCash) : ''
  );
  const [expOpen, setExpOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseRecord['category']>('Tea & Snacks');
  const [expAmount, setExpAmount] = useState('');
  const [expPayMode, setExpPayMode] = useState<'Cash' | 'UPI'>('Cash');
  const [expNote, setExpNote] = useState('');

  // Returns state
  const [retSearch, setRetSearch] = useState('');
  const [selectedBillId, setSelectedBillId] = useState<string>('');
  const [retQtys, setRetQtys] = useState<Record<string, number>>({});
  const [retConditions, setRetConditions] = useState<Record<string, 'good' | 'damaged'>>({});
  const [retRefundMode, setRetRefundMode] = useState<ReturnRecord['refundMode']>('Cash');
  const [retReason, setRetReason] = useState('Customer returned item');

  const selectedAdjProduct = state.products.find((p) => p.id === adjProductId);

  // -------------------- INVENTORY --------------------
  if (mode === 'inventory') {
    return (
      <div className="px-3.5 py-3.5 space-y-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Stock Adjustment (In / Out / Damaged)
          </h3>

          <div>
            <label htmlFor="inv-prod" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Product
            </label>
            <select
              id="inv-prod"
              value={adjProductId}
              onChange={(e) => setAdjProductId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameEn} (Stock: {p.stock} {p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'stock_in', label: 'Stock In (+)' },
                { id: 'stock_out', label: 'Stock Out (-)' },
                { id: 'damaged', label: 'Damaged (-)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAdjType(opt.id)}
                className={`min-h-[42px] rounded-xl text-xs font-bold border transition ${
                  adjType === opt.id
                    ? 'bg-orange-500 border-orange-500 text-white'
                    : 'bg-orange-50/60 dark:bg-slate-950 border-orange-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="inv-qty" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Quantity
              </label>
              <input
                id="inv-qty"
                type="number"
                min={1}
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="inv-reason" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Reason / Note
              </label>
              <input
                id="inv-reason"
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="e.g. Damaged pack"
                className="w-full min-h-[44px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!selectedAdjProduct || (Number(adjQty) || 0) <= 0}
            onClick={() => setConfirmAdjOpen(true)}
            className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-400 text-white text-sm font-bold"
          >
            Review & Apply Adjustment
          </button>
        </div>

        {/* Stock Movement History */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-3.5 py-3 border-b border-slate-100 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-slate-50">
            Movement History ({state.stockMovements.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...state.stockMovements]
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 25)
              .map((m) => (
                <div key={m.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {m.productName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {m.reason} · {m.previousStock} → {m.newStock} · {m.actorRole}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-extrabold font-mono-num shrink-0 ${
                      m.quantityChange >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
                  </span>
                </div>
              ))}
          </div>
        </div>

        <BottomSheet
          open={confirmAdjOpen}
          onClose={() => setConfirmAdjOpen(false)}
          title="Confirm Stock Adjustment"
          subtitle={selectedAdjProduct?.nameEn}
        >
          {selectedAdjProduct && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Apply <strong>{adjType.replace('_', ' ').toUpperCase()}</strong> of{' '}
                <strong className="font-mono-num">{Number(adjQty) || 0}</strong> {selectedAdjProduct.unit} on{' '}
                <strong>{selectedAdjProduct.nameEn}</strong>? Current stock is{' '}
                <strong className="font-mono-num">{selectedAdjProduct.stock}</strong>.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    actions.onAdjustStock({
                      productId: selectedAdjProduct.id,
                      type: adjType,
                      qty: Math.max(1, Math.floor(Number(adjQty) || 1)),
                      reason: adjReason.trim() || `Manual ${adjType.replace('_', ' ')}`,
                    });
                    setAdjReason('');
                    setConfirmAdjOpen(false);
                  }}
                  className="flex-1 min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold"
                >
                  Confirm Adjustment
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAdjOpen(false)}
                  className="min-h-[46px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </BottomSheet>
      </div>
    );
  }

  // -------------------- PURCHASE ENTRY --------------------
  if (mode === 'purchase') {
    const purTotal = purItems.reduce((s, i) => s + i.lineTotal, 0);

    const handleAddPurchaseLine = () => {
      const prod = state.products.find((p) => p.id === purProdId);
      const q = Math.max(1, Math.floor(Number(purQty) || 0));
      const r = Math.max(0, Number(purRate) || 0);
      if (!prod || q <= 0) return;
      setPurItems((prev) => [
        ...prev,
        {
          productId: prod.id,
          productName: prod.nameEn,
          qty: q,
          purchaseRate: r,
          lineTotal: Math.round(q * r * 100) / 100,
        },
      ]);
    };

    const handleSavePurchase = () => {
      if (!purSupplierId || purItems.length === 0) return;
      const paid =
        purPayMode === 'Credit'
          ? Math.max(0, Math.min(purTotal, Number(purPaidStr) || 0))
          : purTotal;
      actions.onCreatePurchase({
        supplierId: purSupplierId,
        items: purItems,
        paidAmount: paid,
        paymentMode: purPayMode,
        notes: purNotes.trim() || 'Stock restock purchase',
      });
      setPurItems([]);
      setPurPaidStr('0');
      setPurNotes('');
    };

    return (
      <div className="px-3.5 py-3.5 space-y-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            New Purchase Entry (Auto-Increases Stock)
          </h3>

          <div>
            <label htmlFor="pur-sup" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Supplier
            </label>
            <select
              id="pur-sup"
              value={purSupplierId}
              onChange={(e) => setPurSupplierId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {state.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.companyName} ({s.name})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
            <label htmlFor="pur-prod" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Add Item to Purchase
            </label>
            <select
              id="pur-prod"
              value={purProdId}
              onChange={(e) => {
                setPurProdId(e.target.value);
                const found = state.products.find((p) => p.id === e.target.value);
                if (found) setPurRate(String(found.purchasePrice));
              }}
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameEn}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                value={purQty}
                onChange={(e) => setPurQty(e.target.value)}
                placeholder="Qty"
                aria-label="Purchase quantity"
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
              />
              <input
                type="number"
                min={0}
                step="0.01"
                value={purRate}
                onChange={(e) => setPurRate(e.target.value)}
                placeholder="Rate ₹"
                aria-label="Purchase rate"
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
              />
              <button
                type="button"
                onClick={handleAddPurchaseLine}
                className="min-h-[42px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold"
              >
                + Add
              </button>
            </div>
          </div>

          {purItems.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {purItems.map((it, idx) => (
                <div key={idx} className="px-3 py-2 flex items-center justify-between text-xs">
                  <span>
                    {it.productName} × {it.qty} @ {formatINR(it.purchaseRate)}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num font-bold">{formatINR(it.lineTotal)}</span>
                    <button
                      type="button"
                      onClick={() => setPurItems((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${it.productName}`}
                      className="text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 flex justify-between text-xs font-extrabold">
                <span>Total Purchase</span>
                <span className="font-mono-num">{formatINR(purTotal)}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="pur-mode" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Payment Mode
              </label>
              <select
                id="pur-mode"
                value={purPayMode}
                onChange={(e) => setPurPayMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
              >
                <option value="Credit">Supplier Credit (Udhaar)</option>
                <option value="Cash">Cash Paid</option>
                <option value="UPI">UPI Paid</option>
              </select>
            </div>
            {purPayMode === 'Credit' && (
              <div>
                <label htmlFor="pur-paid" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Advance Paid (₹)
                </label>
                <input
                  id="pur-paid"
                  type="number"
                  min={0}
                  value={purPaidStr}
                  onChange={(e) => setPurPaidStr(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
                />
              </div>
            )}
          </div>

          <input
            type="text"
            value={purNotes}
            onChange={(e) => setPurNotes(e.target.value)}
            placeholder="Supplier bill reference / notes"
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />

          <button
            type="button"
            disabled={purItems.length === 0}
            onClick={handleSavePurchase}
            className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-400 text-white text-sm font-bold"
          >
            Save Purchase & Update Stock
          </button>
        </div>

        {/* Purchase History */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
            Recent Purchases ({state.purchases.length})
          </div>
          {[...state.purchases]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((p) => (
              <div
                key={p.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-50">
                      {p.purchaseNo} · {p.supplierName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(p.date).toLocaleDateString('en-IN')} · {p.items.length} items · {p.paymentMode}
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-slate-50">
                      {formatINR(p.totalAmount)}
                    </div>
                    {p.dueAmount > 0 && (
                      <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        Due {formatINR(p.dueAmount)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
        </div>
      </div>
    );
  }

  // -------------------- PAYMENTS & MANUAL UPI VERIFICATION QUEUE --------------------
  if (mode === 'payments') {
    const upiBills = state.bills
      .filter((b) => b.onlinePaid > 0)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const filteredUpi = upiBills.filter((b) => {
      if (payFilter === 'pending') return b.upiVerificationStatus !== 'Verified';
      if (payFilter === 'verified') return b.upiVerificationStatus === 'Verified';
      return true;
    });

    return (
      <div className="px-3.5 py-3.5 space-y-4">
        <div className="flex items-start gap-2 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3">
          <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong>Manual UPI Verification:</strong> This offline POS does not connect directly to bank APIs. Cross-check UTR numbers against your Paytm / Slice merchant settlement log and mark each payment Verified or Flagged.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800">
          {(
            [
              { id: 'all', label: `All UPI (${upiBills.length})` },
              {
                id: 'pending',
                label: `Pending (${upiBills.filter((b) => b.upiVerificationStatus !== 'Verified').length})`,
              },
              {
                id: 'verified',
                label: `Verified (${upiBills.filter((b) => b.upiVerificationStatus === 'Verified').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPayFilter(tab.id)}
              className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold transition ${
                payFilter === tab.id
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'text-orange-900/75 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {filteredUpi.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
              No UPI transactions in this view.
            </div>
          ) : (
            filteredUpi.map((bill) => (
              <div
                key={bill.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {bill.invoiceNumber} · {bill.upiProvider || bill.paymentMode}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {bill.partyName} · UTR: {bill.utrReference || 'Not entered'}
                    </div>
                    <div className="text-[11px] font-semibold mt-0.5">
                      Status:{' '}
                      <span
                        className={
                          bill.upiVerificationStatus === 'Verified'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : bill.upiVerificationStatus === 'Flagged'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {bill.upiVerificationStatus || 'Pending'}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-base font-extrabold text-slate-900 dark:text-white">
                      {formatINR(bill.onlinePaid)}
                    </div>
                    {bill.cashPaid > 0 && (
                      <div className="text-[10px] text-slate-500">+ Cash {formatINR(bill.cashPaid)}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => actions.onUpdateUpiVerification(bill.id, 'Verified')}
                    className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.onUpdateUpiVerification(bill.id, 'Flagged')}
                    className="min-h-[38px] px-3 inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 text-xs font-bold"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Flag
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.onViewReceipt(bill)}
                    className="min-h-[38px] px-3 inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Bill
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // -------------------- OFFERS & DISCOUNTS --------------------
  if (mode === 'offers') {
    const handleCreateOffer = (e: React.FormEvent) => {
      e.preventDefault();
      if (!offerTitle.trim()) return;
      actions.onSaveOffer({
        title: offerTitle.trim(),
        type: offerType,
        value: Math.max(1, Number(offerValue) || 1),
        minBillAmount: Math.max(0, Number(offerMinBill) || 0),
        productId: offerType === 'bogo' && offerProdId ? offerProdId : undefined,
        active: true,
        description: offerDesc.trim() || `${offerType.toUpperCase()} store promotion`,
      });
      setOfferTitle('');
      setOfferDesc('');
      setOfferOpen(false);
    };

    return (
      <div className="px-3.5 py-3.5 space-y-3.5">
        <button
          type="button"
          onClick={() => setOfferOpen(true)}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold"
        >
          <Plus className="w-4 h-4" />
          Create New Offer / Discount
        </button>

        <div className="space-y-2.5">
          {state.offers.map((offer) => (
            <div
              key={offer.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    {offer.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {offer.type === 'percentage'
                      ? `${offer.value}% off`
                      : offer.type === 'fixed'
                      ? `Flat ${formatINR(offer.value)} off`
                      : 'Buy 1 Get 1 Free'}{' '}
                    · Min Bill {formatINR(offer.minBillAmount)}
                  </div>
                  {offer.description && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {offer.description}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => actions.onToggleOffer(offer.id)}
                  aria-label={`Toggle offer ${offer.title}`}
                  className="shrink-0 text-emerald-700 dark:text-emerald-400"
                >
                  {offer.active ? (
                    <ToggleRight className="w-9 h-9" />
                  ) : (
                    <ToggleLeft className="w-9 h-9 text-slate-400" />
                  )}
                </button>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className={offer.active ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
                  {offer.active ? 'Active — Auto-applies in Billing' : 'Paused'}
                </span>
                <button
                  type="button"
                  onClick={() => actions.onDeleteOffer(offer.id)}
                  aria-label={`Delete offer ${offer.title}`}
                  className="text-rose-700 dark:text-rose-400 font-semibold"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>

        <BottomSheet open={offerOpen} onClose={() => setOfferOpen(false)} title="Create Store Offer">
          <form onSubmit={handleCreateOffer} className="space-y-3">
            <div>
              <label htmlFor="off-title" className="block text-xs font-bold mb-1">Offer Title *</label>
              <input
                id="off-title"
                type="text"
                required
                value={offerTitle}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="e.g. Weekend 5% Off"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="off-type" className="block text-xs font-bold mb-1">Offer Type</label>
                <select
                  id="off-type"
                  value={offerType}
                  onChange={(e) => setOfferType(e.target.value as Offer['type'])}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (₹)</option>
                  <option value="bogo">Buy 1 Get 1 (BOGO)</option>
                </select>
              </div>
              <div>
                <label htmlFor="off-val" className="block text-xs font-bold mb-1">
                  {offerType === 'percentage' ? 'Discount %' : offerType === 'fixed' ? 'Flat ₹ Off' : 'Free Units'}
                </label>
                <input
                  id="off-val"
                  type="number"
                  min={1}
                  value={offerValue}
                  onChange={(e) => setOfferValue(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label htmlFor="off-min" className="block text-xs font-bold mb-1">Minimum Bill Amount (₹)</label>
              <input
                id="off-min"
                type="number"
                min={0}
                value={offerMinBill}
                onChange={(e) => setOfferMinBill(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
              />
            </div>

            {offerType === 'bogo' && (
              <div>
                <label htmlFor="off-prod" className="block text-xs font-bold mb-1">Product for BOGO (Optional)</label>
                <select
                  id="off-prod"
                  value={offerProdId}
                  onChange={(e) => setOfferProdId(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="">Any item in cart</option>
                  {state.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="off-desc" className="block text-xs font-bold mb-1">Description</label>
              <input
                id="off-desc"
                type="text"
                value={offerDesc}
                onChange={(e) => setOfferDesc(e.target.value)}
                placeholder="Short counter description"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <button type="submit" className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold">
              Save Offer
            </button>
          </form>
        </BottomSheet>
      </div>
    );
  }

  // -------------------- CASH & EXPENSES --------------------
  if (mode === 'cash_expenses') {
    const reg = state.cashRegister;
    const expectedCash =
      reg.openingCash +
      reg.cashSalesToday +
      reg.cashUdhaarCollected -
      reg.cashExpensesToday -
      reg.cashPurchasesToday -
      reg.cashRefundsToday;

    const handleSaveExpense = (e: React.FormEvent) => {
      e.preventDefault();
      const amt = Number(expAmount);
      if (!expTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
      actions.onAddExpense({
        title: expTitle.trim(),
        category: expCategory,
        amount: amt,
        paymentMode: expPayMode,
        note: expNote.trim(),
      });
      setExpTitle('');
      setExpAmount('');
      setExpNote('');
      setExpOpen(false);
    };

    return (
      <div className="px-3.5 py-3.5 space-y-4">
        {/* Cash Drawer Register Card */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Cash Register ({reg.date})
            </h3>
            <span className="text-base font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
              {formatINR(expectedCash)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5">
              <div className="text-slate-500">Opening Cash</div>
              <div className="font-mono-num font-bold mt-0.5">{formatINR(reg.openingCash)}</div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5">
              <div className="text-slate-500">Cash Sales + Udhaar</div>
              <div className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                +{formatINR(reg.cashSalesToday + reg.cashUdhaarCollected)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5">
              <div className="text-slate-500">Cash Expenses & Out</div>
              <div className="font-mono-num font-bold text-rose-700 dark:text-rose-400 mt-0.5">
                -{formatINR(reg.cashExpensesToday + reg.cashPurchasesToday + reg.cashRefundsToday)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5">
              <div className="text-slate-500">Closing Counted</div>
              <div className="font-mono-num font-bold mt-0.5">
                {reg.closingCountedCash !== undefined ? formatINR(reg.closingCountedCash) : 'Open'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="reg-open" className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Opening Float (₹)
              </label>
              <input
                id="reg-open"
                type="number"
                min={0}
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="reg-close" className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Closing Count (₹)
              </label>
              <input
                id="reg-close"
                type="number"
                min={0}
                value={closingCashInput}
                onChange={(e) => setClosingCashInput(e.target.value)}
                placeholder="End of day"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              actions.onUpdateCashRegister(
                Math.max(0, Number(openingCashInput) || 0),
                closingCashInput.trim() ? Math.max(0, Number(closingCashInput) || 0) : undefined
              )
            }
            className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold"
          >
            Update Cash Drawer
          </button>
        </div>

        {/* Expenses List */}
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Shop Expenses ({state.expenses.length})
          </h3>
          <button
            type="button"
            onClick={() => setExpOpen(true)}
            className="min-h-[38px] px-3 inline-flex items-center gap-1 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>

        <div className="space-y-2">
          {[...state.expenses]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((exp) => (
              <div
                key={exp.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-50 truncate">
                    {exp.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {exp.category} · {exp.paymentMode} · {new Date(exp.date).toLocaleDateString('en-IN')}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-extrabold font-mono-num text-rose-700 dark:text-rose-400">
                    -{formatINR(exp.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => actions.onDeleteExpense(exp.id)}
                    aria-label={`Delete expense ${exp.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
        </div>

        <BottomSheet open={expOpen} onClose={() => setExpOpen(false)} title="Add Shop Expense">
          <form onSubmit={handleSaveExpense} className="space-y-3">
            <div>
              <label htmlFor="exp-title" className="block text-xs font-bold mb-1">Expense Title *</label>
              <input
                id="exp-title"
                type="text"
                required
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="e.g. Electricity bill, Carry bags"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="exp-cat" className="block text-xs font-bold mb-1">Category</label>
                <select
                  id="exp-cat"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseRecord['category'])}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {(['Electricity', 'Rent', 'Staff Salary', 'Transport', 'Packaging', 'Tea & Snacks', 'Maintenance', 'Other'] as const).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="exp-amt" className="block text-xs font-bold mb-1">Amount (₹) *</label>
                <input
                  id="exp-amt"
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label htmlFor="exp-pay" className="block text-xs font-bold mb-1">Paid From</label>
              <select
                id="exp-pay"
                value={expPayMode}
                onChange={(e) => setExpPayMode(e.target.value as 'Cash' | 'UPI')}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="Cash">Cash Drawer</option>
                <option value="UPI">UPI / Bank</option>
              </select>
            </div>

            <input
              type="text"
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              placeholder="Optional note"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />

            <button type="submit" className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold">
              Save Expense
            </button>
          </form>
        </BottomSheet>
      </div>
    );
  }

  // -------------------- RETURNS & REFUNDS --------------------
  const matchedBills = useMemo(() => {
    const q = retSearch.trim().toLowerCase();
    return [...state.bills]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter(
        (b) =>
          !q ||
          b.invoiceNumber.toLowerCase().includes(q) ||
          b.partyName.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [state.bills, retSearch]);

  const selectedBill = state.bills.find((b) => b.id === selectedBillId);

  const computedRefund = selectedBill
    ? selectedBill.items.reduce(
        (sum, it) => sum + (retQtys[it.productId] || 0) * it.unitPrice,
        0
      )
    : 0;

  const handleConfirmReturn = () => {
    if (!selectedBill || computedRefund <= 0) return;
    const retItems = selectedBill.items
      .filter((it) => (retQtys[it.productId] || 0) > 0)
      .map((it) => ({
        productId: it.productId,
        productName: it.nameEn,
        qty: retQtys[it.productId] || 0,
        refundUnitPrice: it.unitPrice,
        condition: retConditions[it.productId] || 'good',
      }));
    if (retItems.length === 0) return;

    actions.onProcessReturn({
      billId: selectedBill.id,
      invoiceNumber: selectedBill.invoiceNumber,
      partyName: selectedBill.partyName,
      items: retItems,
      totalRefund: Math.round(computedRefund * 100) / 100,
      refundMode: retRefundMode,
      reason: retReason.trim() || 'Item returned at counter',
    });
    setSelectedBillId('');
    setRetQtys({});
    setRetConditions({});
  };

  return (
    <div className="px-3.5 py-3.5 space-y-4">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={retSearch}
          onChange={(e) => setRetSearch(e.target.value)}
          placeholder="Search invoice (e.g. INV-1005) or party..."
          aria-label="Search invoice for return"
          className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        />
      </div>

      {!selectedBill ? (
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
            Select Invoice to Process Return
          </div>
          {matchedBills.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setSelectedBillId(b.id);
                setRetQtys({});
                setRetConditions({});
              }}
              className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between text-left"
            >
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {b.invoiceNumber} · {b.partyName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {b.items.length} items · {b.paymentMode}
                </div>
              </div>
              <span className="text-sm font-extrabold font-mono-num">{formatINR(b.grandTotal)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-bold">{selectedBill.invoiceNumber}</div>
              <div className="text-xs text-slate-500">{selectedBill.partyName}</div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBillId('')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            >
              Change Bill
            </button>
          </div>

          <div className="space-y-2.5">
            {selectedBill.items.map((item) => {
              const rq = retQtys[item.productId] || 0;
              const cond = retConditions[item.productId] || 'good';
              return (
                <div
                  key={item.productId}
                  className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 space-y-2"
                >
                  <div className="flex justify-between text-xs font-bold">
                    <span>{item.nameEn}</span>
                    <span className="font-mono-num">
                      Bought {item.qty} @ {formatINR(item.unitPrice)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Return Qty:</span>
                      <input
                        type="number"
                        min={0}
                        max={item.qty}
                        value={rq}
                        onChange={(e) =>
                          setRetQtys((prev) => ({
                            ...prev,
                            [item.productId]: Math.max(0, Math.min(item.qty, Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-16 min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-center"
                      />
                    </div>
                    <select
                      value={cond}
                      onChange={(e) =>
                        setRetConditions((prev) => ({
                          ...prev,
                          [item.productId]: e.target.value as 'good' | 'damaged',
                        }))
                      }
                      className="min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="good">Good (Restock)</option>
                      <option value="damaged">Damaged (Write-off)</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="ret-mode" className="block text-xs font-bold mb-1">Refund Mode</label>
              <select
                id="ret-mode"
                value={retRefundMode}
                onChange={(e) => setRetRefundMode(e.target.value as ReturnRecord['refundMode'])}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="Cash">Cash Refund</option>
                <option value="UPI">UPI Refund</option>
                <option value="Udhaar Adjustment">Udhaar Adjustment</option>
              </select>
            </div>
            <div>
              <label htmlFor="ret-reason" className="block text-xs font-bold mb-1">Reason</label>
              <input
                id="ret-reason"
                type="text"
                value={retReason}
                onChange={(e) => setRetReason(e.target.value)}
                className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={computedRefund <= 0}
            onClick={handleConfirmReturn}
            className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-400 text-white text-sm font-bold"
          >
            Process Refund · {formatINR(computedRefund)}
          </button>
        </div>
      )}

      {state.returns.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-500">Return History ({state.returns.length})</div>
          {[...state.returns].reverse().map((r) => (
            <div
              key={r.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between text-xs"
            >
              <div>
                <div className="font-bold">
                  {r.invoiceNumber} · {r.partyName}
                </div>
                <div className="text-slate-500">
                  {r.items.length} item(s) · {r.refundMode}
                </div>
              </div>
              <span className="font-mono-num font-extrabold text-rose-700 dark:text-rose-400">
                -{formatINR(r.totalRefund)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
