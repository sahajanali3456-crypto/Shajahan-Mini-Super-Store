import React, { useState } from 'react';
import { Download, Smartphone, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (compact) return null;
    return (
      <div className="flex items-center gap-2 rounded-xl bg-orange-100/80 dark:bg-orange-950/40 border border-orange-200/80 dark:border-orange-900 px-3 py-2 text-xs font-medium text-orange-800 dark:text-orange-200">
        <CheckCircle2 className="w-4 h-4 shrink-0 text-orange-600 dark:text-orange-400" />
        <span>Installed as Standalone App</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 text-sm font-semibold active:scale-[0.98] transition"
      >
        <Download className="w-4 h-4" />
        Install POS App (Offline PWA)
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/60 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-orange-800 dark:text-slate-100"
        >
          <Smartphone className="w-4 h-4" />
          Install on iPhone / iPad
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="iOS Install Guide"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-xs rounded-2xl bg-white dark:bg-slate-900 p-5 border border-orange-200/80 dark:border-slate-800 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Add to Home Screen
              </h3>
              <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-2 list-decimal pl-4">
                <li>Tap the <strong>Share</strong> icon in your Safari toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to use offline like a native app.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (compact) return null;

  return (
    <div className="rounded-xl border border-orange-200/70 dark:border-slate-800 bg-orange-50/60 dark:bg-slate-950 p-3 text-xs text-slate-600 dark:text-slate-400">
      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-0.5">
        Android Chrome Install
      </div>
      Open browser menu (⋮) and tap <strong>Install app</strong> or <strong>Add to Home screen</strong> for full offline counter access.
    </div>
  );
};
