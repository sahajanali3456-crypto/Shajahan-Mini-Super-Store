import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Language, StaffRole } from '../types';
import { BottomSheet } from './BottomSheet';
import {
  isOwnerPinConfigured,
  saveOwnerPin,
  verifyOwnerPin,
} from '../utils/ownerPin';

export type FactoryResetMode = 'transactions' | 'full';

interface FactoryResetSectionProps {
  activeRole: StaffRole;
  lang: Language;
  isCloudSignedIn: boolean;
  onDownloadBackup: () => void;
  onExecuteFactoryReset: (mode: FactoryResetMode) => Promise<void>;
  onShowFeedback?: (msg: string) => void;
}

export const FactoryResetSection: React.FC<FactoryResetSectionProps> = ({
  activeRole,
  lang,
  isCloudSignedIn,
  onDownloadBackup,
  onExecuteFactoryReset,
  onShowFeedback,
}) => {
  const isOwner = activeRole === 'Super Admin';

  // Owner PIN setup / change state
  const [pinConfigured, setPinConfigured] = useState<boolean>(() => isOwnerPinConfigured());
  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmNewPinInput, setConfirmNewPinInput] = useState('');
  const [pinSetupError, setPinSetupError] = useState('');
  const [pinSetupSuccess, setPinSetupSuccess] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  // Factory Reset Bottom Sheet state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [resetMode, setResetMode] = useState<FactoryResetMode>('transactions');
  const [backupDownloadedInModal, setBackupDownloadedInModal] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [ownerPinVerifyInput, setOwnerPinVerifyInput] = useState('');
  const [showPinText, setShowPinText] = useState(false);
  const [pinVerified, setPinVerified] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');

  // Inline first-time PIN creation inside bottom sheet when no PIN is configured yet
  const [inlineNewPin, setInlineNewPin] = useState('');
  const [inlineConfirmPin, setInlineConfirmPin] = useState('');
  const [inlinePinErr, setInlinePinErr] = useState('');

  // Re-check PIN configuration whenever modal opens
  useEffect(() => {
    if (sheetOpen) {
      setPinConfigured(isOwnerPinConfigured());
    }
  }, [sheetOpen]);

  // Live async verification of entered Owner PIN / Password
  useEffect(() => {
    let active = true;
    if (!pinConfigured || ownerPinVerifyInput.trim().length < 4) {
      setPinVerified(false);
      return;
    }
    void verifyOwnerPin(ownerPinVerifyInput).then((ok) => {
      if (active) setPinVerified(ok);
    });
    return () => {
      active = false;
    };
  }, [ownerPinVerifyInput, pinConfigured]);

  const resetModalFields = () => {
    setResetMode('transactions');
    setBackupDownloadedInModal(false);
    setConfirmWord('');
    setOwnerPinVerifyInput('');
    setShowPinText(false);
    setPinVerified(false);
    setResetError('');
    setInlineNewPin('');
    setInlineConfirmPin('');
    setInlinePinErr('');
  };

  const openFactoryResetSheet = () => {
    if (!isOwner) return;
    resetModalFields();
    setPinConfigured(isOwnerPinConfigured());
    setSheetOpen(true);
  };

  const handleSavePinCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinSetupError('');
    setPinSetupSuccess('');

    if (pinConfigured) {
      const currentValid = await verifyOwnerPin(currentPinInput);
      if (!currentValid) {
        setPinSetupError('Current Owner PIN / Password is incorrect.');
        return;
      }
    }

    if (newPinInput.trim().length < 4) {
      setPinSetupError('New PIN / Password must be at least 4 characters.');
      return;
    }
    if (newPinInput.trim() !== confirmNewPinInput.trim()) {
      setPinSetupError('PIN / Password confirmation does not match.');
      return;
    }

    setPinSaving(true);
    try {
      await saveOwnerPin(newPinInput);
      setPinConfigured(true);
      setCurrentPinInput('');
      setNewPinInput('');
      setConfirmNewPinInput('');
      setPinSetupOpen(false);
      setPinSetupSuccess('Owner Security PIN saved on this device.');
      onShowFeedback?.('Owner Security PIN saved.');
      setTimeout(() => setPinSetupSuccess(''), 3000);
    } catch (err) {
      setPinSetupError(err instanceof Error ? err.message : 'Failed to save Owner PIN.');
    } finally {
      setPinSaving(false);
    }
  };

  const handleInlineCreatePin = async () => {
    setInlinePinErr('');
    if (inlineNewPin.trim().length < 4) {
      setInlinePinErr('Enter at least 4 characters for your Owner PIN / Password.');
      return;
    }
    if (inlineNewPin.trim() !== inlineConfirmPin.trim()) {
      setInlinePinErr('PIN / Password entries do not match.');
      return;
    }
    try {
      await saveOwnerPin(inlineNewPin);
      setPinConfigured(true);
      setInlineNewPin('');
      setInlineConfirmPin('');
      setOwnerPinVerifyInput('');
      onShowFeedback?.('Owner PIN configured. Enter it below to unlock reset.');
    } catch (err) {
      setInlinePinErr(err instanceof Error ? err.message : 'Could not save PIN.');
    }
  };

  const handleDownloadBackupClick = () => {
    onDownloadBackup();
    setBackupDownloadedInModal(true);
  };

  const isExactResetWord = confirmWord === 'RESET';
  const canConfirmReset =
    isOwner && pinConfigured && isExactResetWord && pinVerified && !resetBusy;

  const handleConfirmFactoryReset = async () => {
    if (!isOwner) return;
    setResetError('');

    if (confirmWord !== 'RESET') {
      setResetError('Please type RESET in exact uppercase letters.');
      return;
    }

    const ok = await verifyOwnerPin(ownerPinVerifyInput);
    if (!ok) {
      setResetError('Owner Password / PIN is incorrect.');
      return;
    }

    setResetBusy(true);
    try {
      await onExecuteFactoryReset(resetMode);
      setSheetOpen(false);
      resetModalFields();
      if (resetMode === 'full') {
        setPinConfigured(false);
      }
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'Factory reset failed. Please try again.'
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <>
      {/* RED-BORDERED DANGER ZONE CARD */}
      <div className="rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border-2 border-rose-300 dark:border-rose-800/90 p-3.5 space-y-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-extrabold text-rose-900 dark:text-rose-200 leading-tight">
              {lang === 'bn'
                ? 'ডেঞ্জার জোন — ফ্যাক্টরি রিসেট'
                : 'Danger Zone — Factory Reset'}
            </h3>
            <p className="text-[11px] text-rose-800/90 dark:text-rose-300/90 mt-0.5 leading-snug">
              {lang === 'bn'
                ? 'শুধুমাত্র সুপার অ্যাডমিন / মালিকের জন্য। স্থায়ীভাবে লেনদেন বা সম্পূর্ণ ডেটা মুছে ফেলুন।'
                : 'Super Admin / Owner only. Permanently clear transaction history or wipe all POS data.'}
            </p>
          </div>
        </div>

        {!isOwner ? (
          /* LOCKED VIEW FOR NON-OWNER ROLES */
          <div className="rounded-xl bg-white/90 dark:bg-slate-900/90 border border-rose-200 dark:border-rose-900/70 p-3 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <div className="font-bold text-rose-800 dark:text-rose-300">
                Owner / Super Admin Access Required
              </div>
              <p className="text-[11px] leading-relaxed">
                Signed in as <span className="font-bold">{activeRole}</span>. Factory Reset controls
                are locked for Cashier, Manager, Stock Manager, and Accountant roles. Switch to{' '}
                <span className="font-bold">Super Admin</span> from the Profile menu to access this
                section.
              </p>
            </div>
          </div>
        ) : (
          /* SUPER ADMIN / OWNER CONTROLS */
          <div className="space-y-2.5">
            {/* Owner Security PIN Management Row */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-rose-200/90 dark:border-rose-900/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <KeyRound className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Owner Security PIN / Password
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pinConfigured
                        ? 'Configured · Required to confirm Factory Reset'
                        : 'Not set yet · Required before Factory Reset'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPinSetupOpen((v) => !v);
                    setPinSetupError('');
                  }}
                  className="min-h-[36px] px-3 rounded-lg border border-orange-200 dark:border-slate-700 bg-orange-50 dark:bg-slate-800 text-orange-800 dark:text-orange-300 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {pinSetupOpen ? 'Close' : pinConfigured ? 'Change PIN' : 'Set PIN'}
                </button>
              </div>

              {pinSetupSuccess && (
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{pinSetupSuccess}</span>
                </div>
              )}

              {pinSetupOpen && (
                <form
                  onSubmit={handleSavePinCard}
                  className="pt-2 border-t border-rose-100 dark:border-slate-800 space-y-2"
                >
                  {pinConfigured && (
                    <div>
                      <label
                        htmlFor="owner-cur-pin"
                        className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Current Owner PIN / Password
                      </label>
                      <input
                        id="owner-cur-pin"
                        type="password"
                        required
                        value={currentPinInput}
                        onChange={(e) => setCurrentPinInput(e.target.value)}
                        placeholder="Enter current PIN"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="owner-new-pin"
                        className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        New PIN / Password *
                      </label>
                      <input
                        id="owner-new-pin"
                        type="password"
                        required
                        minLength={4}
                        value={newPinInput}
                        onChange={(e) => setNewPinInput(e.target.value)}
                        placeholder="Min 4 chars"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="owner-conf-pin"
                        className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Confirm PIN *
                      </label>
                      <input
                        id="owner-conf-pin"
                        type="password"
                        required
                        minLength={4}
                        value={confirmNewPinInput}
                        onChange={(e) => setConfirmNewPinInput(e.target.value)}
                        placeholder="Re-enter PIN"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                  </div>
                  {pinSetupError && (
                    <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                      {pinSetupError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={pinSaving}
                    className="w-full min-h-[42px] rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-bold"
                  >
                    {pinSaving ? 'Saving PIN...' : 'Save Owner Security PIN'}
                  </button>
                </form>
              )}
            </div>

            {/* Primary Danger Trigger */}
            <button
              type="button"
              onClick={openFactoryResetSheet}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white text-xs font-extrabold shadow-sm shadow-rose-600/20 transition"
            >
              <Trash2 className="w-4 h-4" />
              <span>Factory Reset App</span>
            </button>
          </div>
        )}
      </div>

      {/* SECURE FACTORY RESET BOTTOM SHEET */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => {
          if (!resetBusy) setSheetOpen(false);
        }}
        title="Factory Reset App"
        subtitle="Super Admin Verification Required"
      >
        <div className="space-y-4">
          {/* 1. BILINGUAL WARNING (ENGLISH & BENGALI) */}
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 p-3 space-y-1.5">
            <div className="flex items-start gap-2 text-xs font-bold text-rose-900 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>
                Warning: Deleted data cannot be recovered once wiped from this device.
              </span>
            </div>
            <p className="text-[11px] text-rose-800 dark:text-rose-300 leading-relaxed pl-6">
              সতর্কতা: একবার মুছে ফেললে ডেটা আর পুনরুদ্ধার করা যাবে না। রিসেট করার আগে নিচের বাটন থেকে JSON ব্যাকআপ ডাউনলোড করে রাখুন।
            </p>
            {isCloudSignedIn && (
              <p className="text-[11px] text-rose-800/90 dark:text-rose-300/90 pl-6 pt-1 border-t border-rose-200/80 dark:border-rose-800/60">
                Cloud Sync will be signed out on this device after reset so previous cloud records do not overwrite your clean local store.
              </p>
            )}
          </div>

          {/* 2. PROMINENT DOWNLOAD BACKUP FIRST BUTTON */}
          <button
            type="button"
            onClick={handleDownloadBackupClick}
            className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border text-xs font-extrabold transition ${
              backupDownloadedInModal
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-orange-500 hover:bg-orange-600 border-orange-500 text-white shadow-sm shadow-orange-500/20'
            }`}
          >
            {backupDownloadedInModal ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Backup Downloaded (JSON) · Download Again</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Download Backup First (JSON)</span>
              </>
            )}
          </button>

          {/* 3. TWO RESET MODE OPTIONS */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Select Reset Mode
            </div>

            {/* Option A: Reset Transactions Only */}
            <button
              type="button"
              onClick={() => setResetMode('transactions')}
              className={`w-full text-left rounded-xl p-3 border-2 transition ${
                resetMode === 'transactions'
                  ? 'border-orange-500 bg-orange-50/80 dark:bg-orange-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Option A: Reset Transactions Only
                </span>
                <span
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    resetMode === 'transactions'
                      ? 'border-orange-500 bg-orange-500'
                      : 'border-slate-400'
                  }`}
                >
                  {resetMode === 'transactions' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                <span className="font-bold text-rose-700 dark:text-rose-400">Clears:</span> Bills,
                Sales History, Purchases, Expenses, Cash Register, Udhaar Ledgers, Returns, Stock
                Logs, Notes, Calendar Events &amp; Sync Queue.
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 leading-relaxed">
                <span className="font-bold">Keeps:</span> Store Profile, Custom Logo, Products,
                Customers, Retailers, Suppliers, Offers &amp; Staff accounts.
              </p>
            </button>

            {/* Option B: Full Factory Reset */}
            <button
              type="button"
              onClick={() => setResetMode('full')}
              className={`w-full text-left rounded-xl p-3 border-2 transition ${
                resetMode === 'full'
                  ? 'border-rose-600 bg-rose-50/80 dark:bg-rose-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-rose-800 dark:text-rose-300">
                  Option B: Full Factory Reset
                </span>
                <span
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    resetMode === 'full' ? 'border-rose-600 bg-rose-600' : 'border-slate-400'
                  }`}
                >
                  {resetMode === 'full' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                <span className="font-bold text-rose-700 dark:text-rose-400">
                  Wipes EVERYTHING:
                </span>{' '}
                Deletes ALL IndexedDB databases &amp; localStorage data including Products,
                Customers, Retailers, Suppliers, Custom Logo, PIN &amp; Settings, and resets to a
                fresh clean state.
              </p>
            </button>
          </div>

          {/* 4. MANDATORY OWNER PIN SETUP (IF NOT YET CONFIGURED) */}
          {!pinConfigured && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-3 space-y-2.5">
              <div className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>Create Owner Password / PIN First</span>
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                No Owner PIN is configured on this device yet. Set a 4+ character PIN/Password below
                to authorize this factory reset.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  value={inlineNewPin}
                  onChange={(e) => setInlineNewPin(e.target.value)}
                  placeholder="New PIN (4+ chars)"
                  aria-label="New Owner PIN"
                  className="min-h-[42px] px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="password"
                  value={inlineConfirmPin}
                  onChange={(e) => setInlineConfirmPin(e.target.value)}
                  placeholder="Confirm PIN"
                  aria-label="Confirm Owner PIN"
                  className="min-h-[42px] px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              {inlinePinErr && (
                <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                  {inlinePinErr}
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleInlineCreatePin()}
                className="w-full min-h-[42px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
              >
                Save Owner PIN &amp; Continue
              </button>
            </div>
          )}

          {/* 5. MANDATORY VERIFICATION INPUTS: EXACT "RESET" + OWNER PIN/PASSWORD */}
          <div className="space-y-3 pt-1 border-t border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="factory-reset-word"
                  className="text-xs font-bold text-slate-800 dark:text-slate-200"
                >
                  Type <span className="font-mono-num text-rose-700 dark:text-rose-400">RESET</span>{' '}
                  to confirm (case-sensitive)
                </label>
                {isExactResetWord && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    Matched
                  </span>
                )}
              </div>
              <input
                id="factory-reset-word"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={confirmWord}
                onChange={(e) => setConfirmWord(e.target.value)}
                placeholder="Type RESET"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num font-bold tracking-wider"
              />
              {confirmWord.length > 0 && !isExactResetWord && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                  Must match exact uppercase word: RESET
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="factory-reset-pin"
                  className="text-xs font-bold text-slate-800 dark:text-slate-200"
                >
                  Enter Owner Password / PIN
                </label>
                {pinVerified && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    Verified
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  id="factory-reset-pin"
                  type={showPinText ? 'text' : 'password'}
                  autoComplete="off"
                  disabled={!pinConfigured}
                  value={ownerPinVerifyInput}
                  onChange={(e) => setOwnerPinVerifyInput(e.target.value)}
                  placeholder={
                    pinConfigured ? 'Enter your Owner PIN / Password' : 'Create Owner PIN above first'
                  }
                  className="w-full min-h-[44px] pl-3 pr-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50 text-sm"
                />
                <button
                  type="button"
                  disabled={!pinConfigured}
                  onClick={() => setShowPinText((v) => !v)}
                  aria-label={showPinText ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {showPinText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {pinConfigured && ownerPinVerifyInput.length >= 4 && !pinVerified && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                  PIN / Password does not match stored Owner PIN.
                </div>
              )}
            </div>
          </div>

          {resetError && (
            <div className="rounded-xl bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-200">
              {resetError}
            </div>
          )}

          {/* 6. ACTION BUTTONS */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              disabled={resetBusy}
              onClick={() => setSheetOpen(false)}
              className="min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canConfirmReset}
              onClick={() => void handleConfirmFactoryReset()}
              className="col-span-2 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-extrabold transition"
            >
              {resetBusy ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Resetting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>Confirm Factory Reset</span>
                </>
              )}
            </button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
};
