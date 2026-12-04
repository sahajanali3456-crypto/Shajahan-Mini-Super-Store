import React from 'react';
import { Cloud, CloudOff, FileSpreadsheet, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncStatus } from '../services/firestoreSync';
import { GoogleSignInButton } from './GoogleSignInButton';
import { StoreLogo } from './StoreLogo';

export interface CloudAuthContextProps {
  user: User | null;
  authReady: boolean;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: string | null;
  pendingCount: number;
  isOffline: boolean;
  authBusy: boolean;
  hasSheetsToken: boolean;
  accessToken: string | null;
  storeLogo?: string;
  storeName?: string;
  onSignIn: () => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
  onSyncNow: () => void;
  onOpenGoogleSheets?: () => void;
}

interface Props {
  cloud: CloudAuthContextProps;
  compact?: boolean;
}

export const CloudSyncCard: React.FC<Props> = ({ cloud, compact = false }) => {
  const {
    user,
    authReady,
    syncStatus,
    lastSyncedAt,
    pendingCount,
    isOffline,
    authBusy,
    storeLogo,
    storeName = 'SHAJAHAN MINI SUPER STORE',
    onSignIn,
    onSignOut,
    onSyncNow,
    onOpenGoogleSheets,
  } = cloud;

  const statusLabel = !authReady
    ? 'Checking account...'
    : !user
    ? 'Local device only'
    : isOffline
    ? `Offline · ${pendingCount} queued`
    : syncStatus === 'syncing' || syncStatus === 'connecting'
    ? 'Syncing with Firebase...'
    : syncStatus === 'error'
    ? 'Sync paused · Retry'
    : 'Synced to Firebase';

  const statusTone =
    !user || isOffline
      ? 'text-orange-700 dark:text-orange-300 bg-orange-100 dark:bg-orange-950/50 border-orange-200 dark:border-orange-900'
      : syncStatus === 'error'
      ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900'
      : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900';

  return (
    <div
      className={`rounded-2xl border border-orange-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 ${
        compact ? 'p-3' : 'p-3.5'
      } space-y-3`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              user && !isOffline
                ? 'bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300'
                : 'bg-orange-50 dark:bg-slate-800 text-orange-600 dark:text-slate-300'
            }`}
          >
            {user && !isOffline ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-slate-50 truncate">
              Firebase & Google Sheets
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user ? user.email || user.displayName || 'Google Account' : 'Cloud backup & Sheets'}
            </div>
          </div>
        </div>

        <span
          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap shrink-0 ${statusTone}`}
        >
          {statusLabel}
        </span>
      </div>

      {!user ? (
        <div className="space-y-2.5">
          <div className="flex flex-col items-center text-center rounded-xl bg-orange-50/70 dark:bg-slate-950 border border-orange-200/60 dark:border-slate-800 px-3 py-3 space-y-1.5">
            <StoreLogo logo={storeLogo} storeName={storeName} size="md" rounded="2xl" />
            <div className="text-[11px] font-extrabold tracking-tight text-slate-900 dark:text-white uppercase">
              {storeName}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with Google to back up store data to Cloud Firestore and sync spreadsheets with Google Sheets.
            </p>
          </div>
          <GoogleSignInButton
            onClick={onSignIn}
            disabled={!authReady || isOffline}
            loading={authBusy}
            label={isOffline ? 'Go Online to Sign in' : 'Sign in with Google'}
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 rounded-xl bg-orange-50/60 dark:bg-slate-950 border border-orange-200/70 dark:border-slate-800 px-2.5 py-2">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Store owner'}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-orange-500 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {(user.displayName || user.email || 'S').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {user.displayName || 'Store Account'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                <ShieldCheck className="w-3 h-3 text-orange-600 dark:text-orange-400 shrink-0" />
                <span className="truncate">
                  {lastSyncedAt
                    ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : 'Private store vault active'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isOffline || syncStatus === 'syncing'}
              onClick={onSyncNow}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-bold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
            <button
              type="button"
              disabled={authBusy}
              onClick={onSignOut}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {onOpenGoogleSheets && (
        <button
          type="button"
          onClick={onOpenGoogleSheets}
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-200/80 dark:border-orange-900/70 bg-orange-100/80 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 text-xs font-bold"
        >
          <FileSpreadsheet className="w-4 h-4" />
          Open Google Sheets Sync & Import
        </button>
      )}
    </div>
  );
};
