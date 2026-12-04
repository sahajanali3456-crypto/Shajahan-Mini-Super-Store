import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, RotateCcw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Language } from '../types';
import { compressLogoFileToDataUrl } from '../utils/logo';
import { t } from '../utils/i18n';
import { StoreLogo } from './StoreLogo';
import { BottomSheet } from './BottomSheet';

interface StoreLogoManagerProps {
  logo?: string;
  storeName: string;
  lang?: Language;
  compact?: boolean;
  onSaveLogo: (dataUrl: string, source: 'upload' | 'camera') => void;
  onResetLogo: () => void;
}

export const StoreLogoManager: React.FC<StoreLogoManagerProps> = ({
  logo,
  storeName,
  lang = 'en',
  compact = false,
  onSaveLogo,
  onResetLogo,
}) => {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    source: 'upload' | 'camera'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const compressed = await compressLogoFileToDataUrl(file, 256);
      onSaveLogo(compressed, source);
      setStatusMsg('Store logo saved offline (256×256 optimized).');
      setTimeout(() => setStatusMsg(''), 2800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process logo image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 ${
        compact ? 'p-3' : 'p-3.5'
      } space-y-3`}
    >
      <div className="flex items-center gap-3">
        <StoreLogo
          logo={logo}
          storeName={storeName}
          size={compact ? 'md' : 'lg'}
          rounded="2xl"
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
            {t(lang, 'storeLogoTitle')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
            {logo
              ? 'Custom logo active · Shown in header, receipts & QR labels'
              : 'Using default store icon · Upload PNG, JPG, or WEBP (auto-resized to 256×256)'}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs font-medium text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-1.5 rounded-xl bg-orange-100 dark:bg-orange-950/50 border border-orange-200/80 dark:border-orange-900 px-3 py-2 text-xs font-semibold text-orange-800 dark:text-orange-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-orange-600 dark:text-orange-400" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Hidden inputs for gallery upload & direct mobile camera capture */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => void handleFileChange(e, 'upload')}
        className="hidden"
        aria-label="Upload store logo from gallery"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleFileChange(e, 'camera')}
        className="hidden"
        aria-label="Take store logo photo with camera"
      />

      {/* Touch-friendly 3-button action bar */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => uploadInputRef.current?.click()}
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-bold active:scale-[0.98] transition"
        >
          <ImagePlus className="w-4 h-4" />
          {busy ? 'Processing...' : t(lang, 'uploadLogo')}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => cameraInputRef.current?.click()}
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-100 dark:bg-orange-950/60 hover:bg-orange-200/80 dark:hover:bg-orange-950 border border-orange-200/80 dark:border-orange-900/70 disabled:opacity-50 text-orange-700 dark:text-orange-300 text-xs font-bold active:scale-[0.98] transition"
        >
          <Camera className="w-4 h-4" />
          {t(lang, 'takePhoto')}
        </button>
      </div>

      <button
        type="button"
        disabled={!logo || busy}
        onClick={() => setConfirmResetOpen(true)}
        className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-200/80 dark:border-slate-700 disabled:opacity-45 text-slate-700 dark:text-slate-300 hover:bg-orange-50 dark:hover:bg-slate-800 text-xs font-bold transition"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {t(lang, 'resetDefault')}
      </button>

      {/* Confirmation Sheet before Resetting Custom Logo */}
      <BottomSheet
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Reset Store Logo?"
        subtitle="Restore default store icon"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900 p-3">
            <AlertTriangle className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              Remove the custom uploaded logo and restore the default store icon across the header, receipts, and QR labels? This change is logged in the Audit Log.
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="min-h-[44px] rounded-xl border border-orange-200/80 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                onResetLogo();
                setConfirmResetOpen(false);
                setStatusMsg('Default store icon restored.');
                setTimeout(() => setStatusMsg(''), 2500);
              }}
              className="min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
            >
              Confirm Reset
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
