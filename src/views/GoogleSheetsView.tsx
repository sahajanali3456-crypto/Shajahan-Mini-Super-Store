import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderSearch,
  Plus,
  RefreshCw,
  Search,
  Upload,
  Download,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { PosAppState } from '../types';
import {
  ALL_STORE_SHEET_TABS,
  createStoreSpreadsheet,
  DriveSpreadsheetFile,
  getSpreadsheetMetadata,
  listGoogleSpreadsheets,
  ParsedSheetProductDraft,
  parseProductsFromSheetRows,
  previewImportDiff,
  readSheetTabValues,
  SheetsAuthError,
  SpreadsheetMetadata,
  StoreSheetTabKey,
  syncStoreTabsToSpreadsheet,
} from '../services/googleSheets';
import {
  GooglePickerMode,
  openGooglePicker,
  PickedDriveFile,
} from '../services/googlePicker';
import { BottomSheet } from '../components/BottomSheet';
import { GoogleSignInButton } from '../components/GoogleSignInButton';

interface GoogleSheetsViewProps {
  state: PosAppState;
  user: User | null;
  accessToken: string | null;
  isOffline: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onAuthExpired: () => void;
  onImportProducts: (drafts: ParsedSheetProductDraft[], sourceLabel: string) => void;
  onShowToast: (msg: string) => void;
}

type SheetsSubTab = 'sync' | 'browse' | 'import';

interface ConfirmDialogState {
  kind: 'create' | 'sync' | 'import';
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
}

const LINKED_SHEET_STORAGE_KEY = 'shajahan_pos_linked_sheet';

export const GoogleSheetsView: React.FC<GoogleSheetsViewProps> = ({
  state,
  user,
  accessToken,
  isOffline,
  authBusy,
  onSignIn,
  onAuthExpired,
  onImportProducts,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<SheetsSubTab>('sync');
  const [selectedExportTabs, setSelectedExportTabs] = useState<StoreSheetTabKey[]>([
    'Products',
    'Bills',
    'Customers_Udhaar',
    'Summary',
  ]);

  // Linked spreadsheet metadata (only non-sensitive ID/title cached locally; OAuth token is strictly in memory)
  const [linkedSheet, setLinkedSheet] = useState<{ id: string; name: string; url: string } | null>(() => {
    try {
      const saved = localStorage.getItem(LINKED_SHEET_STORAGE_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (parsed?.id && parsed?.name) return parsed;
    } catch {
      // ignore
    }
    return null;
  });

  const [newWorkbookTitle, setNewWorkbookTitle] = useState(
    `${state.settings.storeName} — POS Ledger`
  );

  // Drive browser state
  const [driveSearch, setDriveSearch] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveLoadedOnce, setDriveLoadedOnce] = useState(false);

  // Active spreadsheet metadata & tab preview state (never hardcodes "Sheet1")
  const [inspectedMeta, setInspectedMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTabName, setSelectedTabName] = useState<string>('');
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Import state
  const [parsedImport, setParsedImport] = useState<{
    products: ParsedSheetProductDraft[];
    skippedRows: number;
    detectedHeaders: string[];
  } | null>(null);

  // Operation state & explicit confirmation dialog
  const [busyMsg, setBusyMsg] = useState<string>('');
  const [pickerOpening, setPickerOpening] = useState(false);
  const [pickedDriveFile, setPickedDriveFile] = useState<PickedDriveFile | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [lastSyncInfo, setLastSyncInfo] = useState<string>('');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const needsAuth = !user || !accessToken;

  const saveLinkedSheet = (meta: { id: string; name: string; url: string } | null) => {
    setLinkedSheet(meta);
    try {
      if (meta) localStorage.setItem(LINKED_SHEET_STORAGE_KEY, JSON.stringify(meta));
      else localStorage.removeItem(LINKED_SHEET_STORAGE_KEY);
    } catch {
      // ignore storage quota errors
    }
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof SheetsAuthError) {
      setErrorMsg(err.message);
      onAuthExpired();
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : 'Google Sheets request failed.');
  };

  const fetchDriveSpreadsheets = async (q = driveSearch) => {
    if (!accessToken || isOffline) return;
    setDriveLoading(true);
    setErrorMsg('');
    try {
      const files = await listGoogleSpreadsheets(accessToken, q);
      setDriveFiles(files);
      setDriveLoadedOnce(true);
    } catch (err) {
      handleApiError(err);
    } finally {
      setDriveLoading(false);
    }
  };

  useEffect(() => {
    if (accessToken && !isOffline && (activeTab === 'browse' || activeTab === 'import') && !driveLoadedOnce) {
      void fetchDriveSpreadsheets('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, isOffline, activeTab]);

  const inspectSpreadsheet = async (spreadsheetId: string) => {
    if (!accessToken || isOffline) return;
    setPreviewLoading(true);
    setErrorMsg('');
    setParsedImport(null);
    try {
      const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
      setInspectedMeta(meta);
      const firstTitle = meta.sheets[0]?.title || '';
      setSelectedTabName(firstTitle);
      if (firstTitle) {
        const rows = await readSheetTabValues(accessToken, spreadsheetId, firstTitle, 'A1:Z200');
        setPreviewRows(rows);
      } else {
        setPreviewRows([]);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setPreviewLoading(false);
    }
  };

  const loadSpecificTab = async (spreadsheetId: string, tabTitle: string) => {
    if (!accessToken || isOffline || !tabTitle) return;
    setSelectedTabName(tabTitle);
    setPreviewLoading(true);
    setErrorMsg('');
    setParsedImport(null);
    try {
      const rows = await readSheetTabValues(accessToken, spreadsheetId, tabTitle, 'A1:Z500');
      setPreviewRows(rows);
    } catch (err) {
      handleApiError(err);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleOpenPicker = async (
    mode: GooglePickerMode,
    purpose: 'link' | 'browse' | 'import'
  ) => {
    if (!accessToken || isOffline) return;
    setPickerOpening(true);
    setErrorMsg('');
    try {
      const result = await openGooglePicker({
        accessToken,
        mode,
        title:
          purpose === 'link'
            ? 'Select Google Sheet to Link'
            : purpose === 'import'
            ? 'Select Product Sheet to Import'
            : 'Pick a File from Google Drive',
      });
      if (result.action !== 'picked' || result.docs.length === 0) return;
      const picked = result.docs[0];
      setPickedDriveFile(picked);

      const isSpreadsheet =
        picked.mimeType === 'application/vnd.google-apps.spreadsheet' ||
        mode === 'spreadsheets';

      if (isSpreadsheet) {
        if (purpose === 'link') {
          saveLinkedSheet({ id: picked.id, name: picked.name, url: picked.url });
          onShowToast(`Linked "${picked.name}" via Google Picker`);
        } else {
          await inspectSpreadsheet(picked.id);
          onShowToast(`Loaded "${picked.name}"`);
        }
      } else {
        onShowToast(`Selected "${picked.name}" from Drive`);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setPickerOpening(false);
    }
  };

  // Auto-load linked sheet metadata when switching to Import tab
  useEffect(() => {
    if (
      activeTab === 'import' &&
      accessToken &&
      !isOffline &&
      linkedSheet &&
      inspectedMeta?.spreadsheetId !== linkedSheet.id
    ) {
      void inspectSpreadsheet(linkedSheet.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, accessToken, isOffline, linkedSheet?.id]);

  const tabRowCounts = useMemo<Record<StoreSheetTabKey, number>>(
    () => ({
      Products: state.products.length,
      Bills: state.bills.length,
      Customers_Udhaar: state.customers.length,
      Retailers: state.retailers.length,
      Expenses: state.expenses.length,
      Purchases: state.purchases.length,
      Summary: 14,
    }),
    [state]
  );

  const toggleExportTab = (tab: StoreSheetTabKey) => {
    setSelectedExportTabs((prev) =>
      prev.includes(tab) ? prev.filter((t) => t !== tab) : [...prev, tab]
    );
  };

  // Request explicit user confirmation before any mutating Sheets/Drive operation
  const requestCreateWorkbookConfirm = () => {
    if (selectedExportTabs.length === 0) {
      setErrorMsg('Select at least one dataset tab to include.');
      return;
    }
    const cleanTitle = newWorkbookTitle.trim() || `${state.settings.storeName} — POS Ledger`;
    setConfirmDialog({
      kind: 'create',
      title: 'Create New Google Spreadsheet?',
      description: `This will create a new Google Sheet in your Google Drive and write your current store records into ${selectedExportTabs.length} tab(s).`,
      details: [
        `Spreadsheet Name: ${cleanTitle}`,
        `Tabs to create & populate: ${selectedExportTabs.join(', ')}`,
      ],
      confirmLabel: 'Create & Sync Sheet',
    });
  };

  const requestSyncExistingConfirm = () => {
    if (!linkedSheet) return;
    if (selectedExportTabs.length === 0) {
      setErrorMsg('Select at least one dataset tab to sync.');
      return;
    }
    const totalRecords = selectedExportTabs.reduce((s, t) => s + tabRowCounts[t], 0);
    setConfirmDialog({
      kind: 'sync',
      title: 'Overwrite Tabs in Google Sheets?',
      description: `This will clear and replace existing cells in the selected tabs of "${linkedSheet.name}" with your current POS data.`,
      details: [
        `Target Spreadsheet: ${linkedSheet.name}`,
        `Tabs to overwrite: ${selectedExportTabs.join(', ')}`,
        `Total records to write: ${totalRecords} rows (+ headers)`,
      ],
      confirmLabel: 'Confirm & Overwrite Tabs',
    });
  };

  const requestImportConfirm = () => {
    if (!parsedImport || parsedImport.products.length === 0 || !inspectedMeta) return;
    const diff = previewImportDiff(state.products, parsedImport.products);
    setConfirmDialog({
      kind: 'import',
      title: 'Import Products into Store POS?',
      description: `Review changes before importing products from "${inspectedMeta.title}" (${selectedTabName}).`,
      details: [
        `New products to add: ${diff.toAdd}`,
        `Existing products (matching barcode) to update: ${diff.toUpdate}`,
        `Blank / skipped rows: ${parsedImport.skippedRows}`,
      ],
      confirmLabel: `Import ${parsedImport.products.length} Products`,
    });
  };

  const executeConfirmedAction = async () => {
    if (!confirmDialog) return;
    const actionKind = confirmDialog.kind;
    setConfirmDialog(null);
    setErrorMsg('');

    if (actionKind === 'import') {
      if (!parsedImport || !inspectedMeta) return;
      onImportProducts(
        parsedImport.products,
        `${inspectedMeta.title} (${selectedTabName})`
      );
      setParsedImport(null);
      return;
    }

    if (!accessToken) {
      onAuthExpired();
      return;
    }

    if (actionKind === 'create') {
      setBusyMsg('Creating Google Spreadsheet & uploading store data...');
      try {
        const title = newWorkbookTitle.trim() || `${state.settings.storeName} — POS Ledger`;
        const meta = await createStoreSpreadsheet(accessToken, title, selectedExportTabs);
        const result = await syncStoreTabsToSpreadsheet(
          accessToken,
          meta.spreadsheetId,
          state,
          selectedExportTabs
        );
        saveLinkedSheet({ id: meta.spreadsheetId, name: meta.title, url: meta.spreadsheetUrl });
        setLastSyncInfo(
          `Created "${meta.title}" · ${result.totalRowsWritten} rows written across ${result.updatedTabs.length} tabs`
        );
        onShowToast('Google Sheet created & synced');
        void fetchDriveSpreadsheets(driveSearch);
      } catch (err) {
        handleApiError(err);
      } finally {
        setBusyMsg('');
      }
      return;
    }

    if (actionKind === 'sync' && linkedSheet) {
      setBusyMsg(`Syncing ${selectedExportTabs.length} tabs to "${linkedSheet.name}"...`);
      try {
        const result = await syncStoreTabsToSpreadsheet(
          accessToken,
          linkedSheet.id,
          state,
          selectedExportTabs
        );
        setLastSyncInfo(
          `Synced ${result.totalRowsWritten} rows across ${result.updatedTabs.length} tabs at ${new Date().toLocaleTimeString(
            'en-IN',
            { hour: '2-digit', minute: '2-digit' }
          )}`
        );
        onShowToast('Synced store data to Google Sheets');
      } catch (err) {
        handleApiError(err);
      } finally {
        setBusyMsg('');
      }
    }
  };

  const handleParseCurrentTab = () => {
    const parsed = parseProductsFromSheetRows(previewRows);
    setParsedImport(parsed);
    if (parsed.products.length === 0) {
      setErrorMsg(
        'No valid product rows found in this tab. Make sure row 1 contains headers like "Product Name", "Barcode", "Selling Price", and "Stock".'
      );
    } else {
      setErrorMsg('');
    }
  };

  return (
    <div className="px-3.5 py-3.5 space-y-3.5">
      {/* Header Status / Auth Gate Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Google Sheets Sync
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user ? user.email || user.displayName : 'Export POS ledger & import stock'}
              </div>
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap shrink-0 ${
              isOffline
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300'
                : !needsAuth
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {isOffline ? 'Offline' : !needsAuth ? 'Connected' : 'Sign-in needed'}
          </span>
        </div>

        {isOffline && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Offline mode is active. Switch back Online to browse Google Drive or sync spreadsheets.
            </span>
          </div>
        )}

        {needsAuth && (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {user
                ? 'For security, Google Sheets permissions stay in memory only. Tap below to reconnect Google Sheets & Drive for this session.'
                : 'Sign in with Google to export your bills, inventory, and Udhaar khata to Google Sheets, or import products from a spreadsheet.'}
            </p>
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isOffline}
              loading={authBusy}
              label={user ? 'Reconnect Google Sheets' : 'Sign in with Google'}
            />
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-2.5 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {lastSyncInfo && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{lastSyncInfo}</span>
          </div>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/75 dark:bg-slate-900">
        {(
          [
            { id: 'sync', label: 'Export / Sync', icon: Upload },
            { id: 'browse', label: 'Browse Drive', icon: FolderSearch },
            { id: 'import', label: 'Import Stock', icon: Download },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition ${
                active
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: EXPORT & SYNC STORE TO GOOGLE SHEETS */}
      {activeTab === 'sync' && (
        <div className="space-y-3.5">
          {/* Linked Spreadsheet Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                Target Spreadsheet
              </div>
              {linkedSheet && (
                <button
                  type="button"
                  onClick={() => saveLinkedSheet(null)}
                  className="text-[11px] font-bold text-slate-500 hover:text-rose-600"
                >
                  Unlink
                </button>
              )}
            </div>

            {linkedSheet ? (
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 space-y-2.5">
                <div className="flex items-start gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-white break-words">
                      {linkedSheet.name}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono truncate">
                      ID: {linkedSheet.id}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={linkedSheet.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Sheet
                  </a>
                  <button
                    type="button"
                    disabled={needsAuth || isOffline || pickerOpening}
                    onClick={() => void handleOpenPicker('spreadsheets', 'link')}
                    className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 disabled:opacity-50 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1"
                  >
                    <FolderSearch className="w-3.5 h-3.5 shrink-0" />
                    <span>{pickerOpening ? 'Opening...' : 'Google Picker'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <label htmlFor="new-sheet-title" className="block text-[11px] font-bold text-slate-500 mb-1">
                    New Workbook Name
                  </label>
                  <input
                    id="new-sheet-title"
                    type="text"
                    value={newWorkbookTitle}
                    onChange={(e) => setNewWorkbookTitle(e.target.value)}
                    placeholder="SHAJAHAN MINI SUPER STORE — POS Ledger"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={needsAuth || isOffline || Boolean(busyMsg)}
                    onClick={requestCreateWorkbookConfirm}
                    className="min-h-[42px] rounded-xl bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-bold inline-flex items-center justify-center gap-1.5 px-2"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Create New</span>
                  </button>
                  <button
                    type="button"
                    disabled={needsAuth || isOffline || pickerOpening}
                    onClick={() => void handleOpenPicker('spreadsheets', 'link')}
                    className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 disabled:opacity-50 text-xs font-bold inline-flex items-center justify-center gap-1.5 px-2"
                  >
                    <FolderSearch className="w-4 h-4 shrink-0" />
                    <span>{pickerOpening ? 'Opening...' : 'Google Picker'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Dataset Selector */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                Store Datasets to Sync ({selectedExportTabs.length})
              </div>
              <button
                type="button"
                onClick={() =>
                  setSelectedExportTabs(
                    selectedExportTabs.length === ALL_STORE_SHEET_TABS.length
                      ? ['Products', 'Bills']
                      : ALL_STORE_SHEET_TABS.map((t) => t.key)
                  )
                }
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400"
              >
                {selectedExportTabs.length === ALL_STORE_SHEET_TABS.length ? 'Select Core' : 'Select All'}
              </button>
            </div>

            <div className="space-y-1.5">
              {ALL_STORE_SHEET_TABS.map((item) => {
                const checked = selectedExportTabs.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleExportTab(item.key)}
                    className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                      checked
                        ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {item.label}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {item.description}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-num font-bold text-slate-600 dark:text-slate-300 shrink-0">
                      {tabRowCounts[item.key]} rows
                    </span>
                  </button>
                );
              })}
            </div>

            {linkedSheet && (
              <button
                type="button"
                disabled={needsAuth || isOffline || selectedExportTabs.length === 0 || Boolean(busyMsg)}
                onClick={requestSyncExistingConfirm}
                className="w-full min-h-[46px] mt-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                {busyMsg || `Sync ${selectedExportTabs.length} Tabs to Linked Sheet`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BROWSE GOOGLE DRIVE SPREADSHEETS & PREVIEW TABS */}
      {activeTab === 'browse' && (
        <div className="space-y-3.5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
            <button
              type="button"
              disabled={needsAuth || isOffline || pickerOpening}
              onClick={() => void handleOpenPicker('all_files', 'browse')}
              className="w-full min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <FolderSearch className="w-4 h-4" />
              {pickerOpening ? 'Opening Google Picker...' : 'Pick File from Google Drive (Picker)'}
            </button>

            {pickedDriveFile && pickedDriveFile.mimeType !== 'application/vnd.google-apps.spreadsheet' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {pickedDriveFile.name}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    Picked via Google Picker · {pickedDriveFile.mimeType || 'Drive File'}
                  </div>
                </div>
                <a
                  href={pickedDriveFile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                >
                  Open
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={driveSearch}
                  onChange={(e) => setDriveSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void fetchDriveSpreadsheets(driveSearch);
                  }}
                  placeholder="Search Google Spreadsheets..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={needsAuth || isOffline || driveLoading}
                onClick={() => void fetchDriveSpreadsheets(driveSearch)}
                aria-label="Refresh Google Drive spreadsheets"
                className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-900 dark:bg-slate-100 disabled:opacity-50 text-white dark:text-slate-900 flex items-center justify-center"
              >
                <RefreshCw className={`w-4 h-4 ${driveLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {needsAuth ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                Sign in with Google above to browse your spreadsheets.
              </div>
            ) : driveLoading ? (
              <div className="text-xs text-slate-500 py-5 text-center">
                Loading Google Spreadsheets from Drive...
              </div>
            ) : driveFiles.length === 0 ? (
              <div className="text-xs text-slate-500 py-5 text-center space-y-2">
                <div>No spreadsheets found in Google Drive.</div>
                <button
                  type="button"
                  onClick={() => setActiveTab('sync')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold"
                >
                  Create First Store Workbook
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5">
                {driveFiles.map((file) => {
                  const isLinked = linkedSheet?.id === file.id;
                  const url =
                    file.webViewLink || `https://docs.google.com/spreadsheets/d/${file.id}/edit`;
                  return (
                    <div
                      key={file.id}
                      className={`rounded-xl border p-2.5 space-y-2 ${
                        isLinked
                          ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white break-words">
                            {file.name}
                          </div>
                          {file.modifiedTime && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              Modified{' '}
                              {new Date(file.modifiedTime).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </div>
                          )}
                        </div>
                        {isLinked && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[9px] font-bold shrink-0">
                            Linked
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            saveLinkedSheet({ id: file.id, name: file.name, url });
                            onShowToast(`Linked "${file.name}"`);
                          }}
                          className="min-h-[34px] rounded-lg bg-emerald-700 text-white text-[11px] font-bold"
                        >
                          {isLinked ? 'Linked for Sync' : 'Link Sheet'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void inspectSpreadsheet(file.id)}
                          className="min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                        >
                          Inspect Tabs
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Dynamic Tab Inspector & Mobile Row Preview */}
          {inspectedMeta && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {inspectedMeta.title}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {inspectedMeta.sheets.length} sheet tab(s) found
                  </div>
                </div>
                <a
                  href={inspectedMeta.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0"
                >
                  Open
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Actual tab names fetched from metadata */}
              <div className="flex flex-wrap gap-1.5">
                {inspectedMeta.sheets.map((tab) => (
                  <button
                    key={tab.sheetId}
                    type="button"
                    onClick={() => void loadSpecificTab(inspectedMeta.spreadsheetId, tab.title)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                      selectedTabName === tab.title
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tab.title}
                  </button>
                ))}
              </div>

              {previewLoading ? (
                <div className="text-xs text-slate-500 py-4 text-center">Reading tab rows...</div>
              ) : previewRows.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">
                  Tab &ldquo;{selectedTabName}&rdquo; is empty.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-slate-500">
                    Showing {Math.min(15, Math.max(0, previewRows.length - 1))} of{' '}
                    {Math.max(0, previewRows.length - 1)} data rows
                  </div>
                  {previewRows.slice(1, 16).map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white break-words">
                        {row[0] || `Row ${rIdx + 2}`}
                      </div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
                        {previewRows[0].slice(1, 7).map((colHeader, cIdx) => {
                          const cellVal = row[cIdx + 1];
                          if (!colHeader && !cellVal) return null;
                          return (
                            <div key={cIdx} className="min-w-0">
                              <span className="text-slate-400">{colHeader || `Col ${cIdx + 2}`}: </span>
                              <span className="font-semibold text-slate-700 dark:text-slate-200 break-words">
                                {cellVal || '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: IMPORT PRODUCTS FROM GOOGLE SHEETS */}
      {activeTab === 'import' && (
        <div className="space-y-3.5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
            <div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                Import Products from Google Sheets
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Pick a spreadsheet and tab containing columns like Product Name, Barcode, Purchase Cost, Selling Price, Wholesale Price, and Stock.
              </p>
            </div>

            {!needsAuth && (
              <>
                <button
                  type="button"
                  disabled={isOffline || pickerOpening}
                  onClick={() => void handleOpenPicker('spreadsheets', 'import')}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <FolderSearch className="w-4 h-4" />
                  {pickerOpening ? 'Opening Google Picker...' : 'Pick Product Sheet via Google Picker'}
                </button>

                <div>
                  <label htmlFor="imp-sheet" className="block text-[11px] font-bold text-slate-500 mb-1">
                    Or Choose Recent Spreadsheet
                  </label>
                  <select
                    id="imp-sheet"
                    value={inspectedMeta?.spreadsheetId || ''}
                    onChange={(e) => {
                      if (e.target.value) void inspectSpreadsheet(e.target.value);
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="">-- Select a Google Spreadsheet --</option>
                    {linkedSheet && !driveFiles.some((f) => f.id === linkedSheet.id) && (
                      <option value={linkedSheet.id}>{linkedSheet.name} (Linked)</option>
                    )}
                    {driveFiles.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                {inspectedMeta && (
                  <div>
                    <label htmlFor="imp-tab" className="block text-[11px] font-bold text-slate-500 mb-1">
                      2. Choose Sheet Tab
                    </label>
                    <select
                      id="imp-tab"
                      value={selectedTabName}
                      onChange={(e) => void loadSpecificTab(inspectedMeta.spreadsheetId, e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                    >
                      {inspectedMeta.sheets.map((s) => (
                        <option key={s.sheetId} value={s.title}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!inspectedMeta || !selectedTabName || previewLoading || isOffline}
                  onClick={handleParseCurrentTab}
                  className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-slate-100 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white dark:text-slate-900 disabled:text-slate-500 text-xs font-bold"
                >
                  {previewLoading ? 'Loading rows...' : `Preview Importable Products (${Math.max(0, previewRows.length - 1)} rows)`}
                </button>
              </>
            )}

            {parsedImport && parsedImport.products.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {parsedImport.products.length} ready to import
                  </span>
                  <span className="text-slate-500">
                    {parsedImport.skippedRows} skipped
                  </span>
                </div>

                <div className="space-y-1.5 max-h-[220px] overflow-y-auto">
                  {parsedImport.products.slice(0, 12).map((p, idx) => (
                    <div
                      key={`${p.barcode}-${idx}`}
                      className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {p.nameEn}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono truncate">
                          {p.barcode} · {p.category} · Stock {p.stock} {p.unit}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                          ₹{p.sellingPrice}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono-num">
                          Cost ₹{p.purchasePrice}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={requestImportConfirm}
                  className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Import {parsedImport.products.length} Products to Store
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MANDATORY EXPLICIT USER CONFIRMATION MODAL FOR ALL MUTATING SHEETS / IMPORT OPERATIONS */}
      <BottomSheet
        open={Boolean(confirmDialog)}
        onClose={() => setConfirmDialog(null)}
        title={confirmDialog?.title || 'Confirm Action'}
        subtitle="Please review changes before proceeding"
      >
        {confirmDialog && (
          <div className="space-y-4">
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              {confirmDialog.description}
            </p>

            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 space-y-1.5">
              {confirmDialog.details.map((line, i) => (
                <div key={i} className="text-xs text-amber-900 dark:text-amber-200 font-medium break-words">
                  • {line}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className="min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
