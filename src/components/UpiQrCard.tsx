import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, AlertTriangle } from 'lucide-react';
import { Language, UpiProvider } from '../types';
import { buildUpiUri, getUpiIdForProvider } from '../utils/upi';
import { formatINR } from '../utils/billing';
import { t } from '../utils/i18n';

interface UpiQrCardProps {
  provider: UpiProvider;
  amount: number;
  invoiceNumber: string;
  storeName: string;
  customPaytmUpi?: string;
  customSliceUpi?: string;
  lang: Language;
  compact?: boolean;
}

export const UpiQrCard: React.FC<UpiQrCardProps> = ({
  provider,
  amount,
  invoiceNumber,
  storeName,
  customPaytmUpi,
  customSliceUpi,
  lang,
  compact = false,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const upiId = getUpiIdForProvider(provider, customPaytmUpi, customSliceUpi);
  const upiUri = buildUpiUri({
    provider,
    vpa: upiId,
    payeeName: storeName,
    amount,
    invoiceNumber,
  });

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(upiUri, {
      width: compact ? 180 : 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiUri, compact]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const el = document.createElement('textarea');
      el.value = upiId;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const accentBg =
    provider === 'Paytm'
      ? 'bg-orange-500 text-white'
      : 'bg-orange-600 text-white';

  return (
    <div className="rounded-2xl border border-orange-200/80 dark:border-slate-800 bg-orange-50/50 dark:bg-slate-950 overflow-hidden">
      <div className={`px-3.5 py-2 flex items-center justify-between ${accentBg}`}>
        <span className="text-xs font-bold tracking-wide">
          {provider} UPI QR
        </span>
        <span className="text-sm font-bold font-mono-num">
          {formatINR(amount)}
        </span>
      </div>

      <div className="p-3.5 flex flex-col items-center text-center gap-2.5">
        <div className="bg-white p-2 rounded-xl border border-orange-200/80 shadow-xs">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`${provider} UPI QR Code for ${formatINR(amount)}`}
              className={compact ? 'w-36 h-36 block' : 'w-44 h-44 block'}
            />
          ) : (
            <div className={`${compact ? 'w-36 h-36' : 'w-44 h-44'} flex items-center justify-center text-xs text-slate-400`}>
              Generating QR...
            </div>
          )}
        </div>

        <div className="w-full space-y-1">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {storeName}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
            {invoiceNumber} · INR {amount.toFixed(2)}
          </div>
        </div>

        <div className="w-full flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 px-3 py-2">
          <span className="text-xs font-mono-num font-semibold text-slate-800 dark:text-slate-200 truncate">
            {upiId}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-orange-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-200/80 dark:hover:bg-slate-700 active:scale-95 transition min-h-[34px]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? t(lang, 'copied') : t(lang, 'copyUpi')}
          </button>
        </div>

        <div className="w-full flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3 py-2 text-left">
          <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
            {t(lang, 'manualUpiWarning')}
          </p>
        </div>
      </div>
    </div>
  );
};
