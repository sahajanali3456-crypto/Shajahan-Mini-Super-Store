import React, { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { Product, StoreSettings } from '../types';
import { Ean13Barcode } from './Ean13Barcode';
import { formatINR } from '../utils/billing';
import { StoreLogo } from './StoreLogo';

interface BarcodeLabelModalProps {
  product: Product | null;
  settings: StoreSettings;
  onClose: () => void;
}

export const BarcodeLabelModal: React.FC<BarcodeLabelModalProps> = ({
  product,
  settings,
  onClose,
}) => {
  const [copies, setCopies] = useState(1);

  if (!product) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 p-3"
      role="dialog"
      aria-modal="true"
      aria-label={`Print barcode label for ${product.nameEn}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[400px] rounded-3xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between px-4 py-3 border-b border-orange-200/70 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Barcode Sticker Preview
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close barcode sticker modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-orange-50 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 bg-orange-50/60 dark:bg-slate-950/60 space-y-3 max-h-[65dvh] overflow-y-auto">
          <div className="no-print flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <label htmlFor="sticker-copies" className="font-medium">
              Number of sticker copies
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCopies((c) => Math.max(1, c - 1))}
                aria-label="Decrease sticker copies"
                className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 border border-orange-200/80 dark:border-slate-700 font-bold"
              >
                -
              </button>
              <input
                id="sticker-copies"
                type="number"
                min={1}
                max={24}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                className="w-12 text-center rounded-lg border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 font-mono-num font-bold text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setCopies((c) => Math.min(24, c + 1))}
                aria-label="Increase sticker copies"
                className="w-8 h-8 rounded-lg bg-orange-500 text-white font-bold"
              >
                +
              </button>
            </div>
          </div>

          <div className="print-area space-y-3">
            {Array.from({ length: copies }).map((_, idx) => (
              <div
                key={idx}
                className="mx-auto max-w-[270px] rounded-xl bg-white text-slate-950 border border-orange-200 p-3 text-center shadow-xs"
              >
                <div className="flex items-center justify-center gap-1.5">
                  {settings.logo && (
                    <StoreLogo
                      logo={settings.logo}
                      storeName={settings.storeName}
                      size="xs"
                      rounded="xl"
                    />
                  )}
                  <div className="text-[10px] font-extrabold tracking-wide uppercase text-orange-700">
                    {settings.storeName}
                  </div>
                </div>
                <div className="text-xs font-bold text-slate-950 mt-1 leading-snug">
                  {product.nameEn}
                </div>
                {product.nameBn && (
                  <div className="text-[11px] text-slate-700">{product.nameBn}</div>
                )}
                <div className="mt-1.5 flex justify-center">
                  <Ean13Barcode code={product.barcode} height={46} moduleWidth={1.8} />
                </div>
                <div className="mt-1.5 pt-1.5 border-t border-dashed border-slate-300 flex items-center justify-between text-xs font-bold font-mono-num">
                  <span>MRP / Price</span>
                  <span className="text-sm">{formatINR(product.sellingPrice)} / {product.unit}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="no-print px-4 py-3 border-t border-orange-200/70 dark:border-slate-800 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold active:scale-[0.98] transition"
          >
            <Printer className="w-4 h-4" />
            Print Label ({copies})
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl bg-orange-100 dark:bg-slate-800 text-orange-800 dark:text-slate-100 text-sm font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
