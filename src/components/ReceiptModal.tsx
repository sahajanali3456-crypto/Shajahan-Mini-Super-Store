import React, { useState } from 'react';
import { Printer, X, CheckCircle2 } from 'lucide-react';
import { Bill, PrinterWidth, StoreSettings } from '../types';
import { formatINR } from '../utils/billing';
import { StoreLogo } from './StoreLogo';

interface ReceiptModalProps {
  bill: Bill | null;
  settings: StoreSettings;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ bill, settings, onClose }) => {
  const [paperWidth, setPaperWidth] = useState<PrinterWidth>(settings.printerWidth);

  if (!bill) return null;

  const widthClass =
    paperWidth === '58mm'
      ? 'max-w-[260px]'
      : paperWidth === '80mm'
      ? 'max-w-[330px]'
      : 'max-w-[390px]';

  const formattedDate = new Date(bill.createdAt).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Receipt ${bill.invoiceNumber}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[420px] max-h-[92dvh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar (hidden when printing) */}
        <div className="no-print flex items-center justify-between px-4 py-3 border-b border-orange-200/70 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-orange-500" />
            <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Bill Saved · {bill.invoiceNumber}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-orange-50 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Paper width selector */}
        <div className="no-print px-4 pt-3 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Receipt Format
          </span>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-orange-100/70 dark:bg-slate-800">
            {(['58mm', '80mm', 'A4'] as PrinterWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition ${
                  paperWidth === w
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'text-orange-800 dark:text-slate-300'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        {/* Printable thermal receipt paper */}
        <div className="flex-1 overflow-y-auto p-4 bg-orange-50/60 dark:bg-slate-950/60">
          <div
            className={`print-area mx-auto ${widthClass} bg-white text-slate-950 rounded-xl border border-orange-200/80 p-4 font-mono-num text-[11px] leading-relaxed shadow-xs`}
          >
            <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
              {settings.showLogoOnReceipt && (
                <div className="flex justify-center mb-1.5">
                  <StoreLogo
                    logo={settings.logo}
                    storeName={settings.storeName}
                    size={paperWidth === 'A4' ? 'md' : 'sm'}
                    rounded="xl"
                  />
                </div>
              )}
              <div className="text-sm font-bold tracking-tight uppercase">
                {settings.storeName}
              </div>
              <div className="text-[11px] text-slate-700">{settings.location}</div>
              {settings.phone && settings.phone !== 'Not configured' && (
                <div className="text-[10px] text-slate-700">Ph: {settings.phone}</div>
              )}
              {settings.gstin && settings.gstin !== 'Not configured' && (
                <div className="text-[10px] text-slate-700">GSTIN: {settings.gstin}</div>
              )}
              <div className="text-[10px] text-slate-600 mt-1">
                {bill.priceMode === 'wholesale' ? 'WHOLESALE TAX/RETAIL MEMO' : 'RETAIL CASH MEMO'}
              </div>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
              <div className="flex justify-between">
                <span>Bill No: {bill.invoiceNumber}</span>
                <span>{formattedDate}</span>
              </div>
              <div className="flex justify-between">
                <span>Party: {bill.partyName}</span>
                <span>By: {bill.cashierName}</span>
              </div>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400">
              <div className="flex justify-between font-bold text-[10px] pb-1 border-b border-slate-200">
                <span className="flex-1">Item</span>
                <span className="w-10 text-right">Qty</span>
                <span className="w-14 text-right">Rate</span>
                <span className="w-16 text-right">Amt</span>
              </div>
              <div className="divide-y divide-slate-100">
                {bill.items.map((item) => {
                  const lineTotal = item.qty * item.unitPrice - item.itemDiscount;
                  return (
                    <div key={item.productId} className="py-1">
                      <div className="flex justify-between gap-1">
                        <span className="flex-1 font-medium leading-tight">{item.nameEn}</span>
                        <span className="w-10 text-right">{item.qty}</span>
                        <span className="w-14 text-right">{item.unitPrice.toFixed(0)}</span>
                        <span className="w-16 text-right font-semibold">{lineTotal.toFixed(2)}</span>
                      </div>
                      {item.itemDiscount > 0 && (
                        <div className="text-[9px] text-slate-600">
                          Item Disc: -{formatINR(item.itemDiscount)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatINR(bill.subtotal)}</span>
              </div>
              {bill.itemDiscountTotal > 0 && (
                <div className="flex justify-between">
                  <span>Item Discount</span>
                  <span>-{formatINR(bill.itemDiscountTotal)}</span>
                </div>
              )}
              {bill.offerDiscountTotal > 0 && (
                <div className="flex justify-between">
                  <span>Offer Discount</span>
                  <span>-{formatINR(bill.offerDiscountTotal)}</span>
                </div>
              )}
              {bill.gstEnabled && (
                <div className="flex justify-between">
                  <span>GST ({bill.gstRate}%)</span>
                  <span>{formatINR(bill.gstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold pt-1 border-t border-slate-300">
                <span>GRAND TOTAL</span>
                <span>{formatINR(bill.grandTotal)}</span>
              </div>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
              <div className="flex justify-between">
                <span>Payment Mode</span>
                <span className="font-bold">{bill.paymentMode}</span>
              </div>
              {bill.cashPaid > 0 && (
                <div className="flex justify-between">
                  <span>Cash Paid</span>
                  <span>{formatINR(bill.cashPaid)}</span>
                </div>
              )}
              {bill.onlinePaid > 0 && (
                <div className="flex justify-between">
                  <span>Online ({bill.upiProvider || 'UPI'})</span>
                  <span>{formatINR(bill.onlinePaid)}</span>
                </div>
              )}
              {bill.udhaarAdded > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Udhaar Added</span>
                  <span>{formatINR(bill.udhaarAdded)}</span>
                </div>
              )}
              {bill.changeReturned > 0 && (
                <div className="flex justify-between">
                  <span>Change Returned</span>
                  <span>{formatINR(bill.changeReturned)}</span>
                </div>
              )}
              {bill.utrReference && (
                <div className="flex justify-between">
                  <span>UTR Ref</span>
                  <span>{bill.utrReference}</span>
                </div>
              )}
            </div>

            <div className="pt-2.5 text-center text-[10px] text-slate-600">
              <div>{settings.receiptFooter}</div>
              <div className="mt-1">Physical Store Purchase · Jathigram, WB</div>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="no-print px-4 py-3 border-t border-orange-200/70 dark:border-slate-800 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold active:scale-[0.98] transition"
          >
            <Printer className="w-4 h-4" />
            Print ({paperWidth})
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl bg-orange-100 dark:bg-slate-800 text-orange-800 dark:text-slate-100 text-sm font-semibold active:scale-[0.98] transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
