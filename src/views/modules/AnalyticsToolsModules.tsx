import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Printer,
  Pin,
  CheckCircle2,
  Circle,
  Trash2,
  Plus,
  Search,
  RefreshCw,
  Upload,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  FolderSearch,
} from 'lucide-react';
import {
  CalendarEvent,
  Language,
  NoteItem,
  PosAppState,
  PrinterWidth,
  StaffMember,
  StaffRole,
  StoreSettings,
} from '../../types';
import { exportToCsv, formatINR, roundCurrency } from '../../utils/billing';
import { t } from '../../utils/i18n';
import { BottomSheet } from '../../components/BottomSheet';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import { CloudAuthContextProps, CloudSyncCard } from '../../components/CloudSyncCard';
import { StoreLogoManager } from '../../components/StoreLogoManager';
import { FactoryResetMode, FactoryResetSection } from '../../components/FactoryResetSection';
import { downloadDriveFileText, openGooglePicker } from '../../services/googlePicker';
import { SheetsAuthError } from '../../services/googleSheets';

export interface AnalyticsToolsActions {
  onAddStaff: (member: Omit<StaffMember, 'id'>) => void;
  onToggleStaff: (id: string) => void;
  onSaveNote: (note: Omit<NoteItem, 'id' | 'createdAt' | 'updatedAt'>, editId?: string) => void;
  onToggleNotePin: (id: string) => void;
  onToggleNoteComplete: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onAddCalendarEvent: (ev: Omit<CalendarEvent, 'id'>) => void;
  onToggleCalendarEvent: (id: string) => void;
  onDeleteCalendarEvent: (id: string) => void;
  onUpdateSettings: (settings: StoreSettings) => void;
  onSaveStoreLogo: (dataUrl: string, source: 'upload' | 'camera') => void;
  onResetStoreLogo: () => void;
  onSyncNow: () => void;
  onRestoreBackup: (json: PosAppState) => void;
  onResetSampleData: () => void;
  onFactoryReset: (mode: FactoryResetMode) => Promise<void>;
}

interface Props {
  mode: 'reports' | 'staff_audit' | 'notes' | 'calculator' | 'calendar' | 'settings';
  state: PosAppState;
  lang?: Language;
  activeRole: StaffRole;
  isOfflineSimulated: boolean;
  onToggleOffline: () => void;
  actions: AnalyticsToolsActions;
  cloud?: CloudAuthContextProps;
}

const ROLE_PERMISSIONS: Record<StaffRole, string[]> = {
  'Super Admin': ['Full POS Billing', 'View Profit & Purchase Cost', 'Delete Accounts & Products', 'Manage Staff & Settings', 'JSON Backup / Restore'],
  Manager: ['Full POS Billing', 'View Profit & Purchase Cost', 'Stock Adjustments & Purchases', 'Manage Offers & Udhaar', 'View Audit Log'],
  Cashier: ['Fast POS Billing & Returns', 'Barcode Scanner', 'View Selling Prices Only', 'Collect Cash / UPI / Split'],
  'Stock Manager': ['Add & Edit Products', 'Print EAN-13 Labels', 'Inventory In/Out/Damaged', 'Purchase Entry'],
  Accountant: ['View Sales & Profit Reports', 'Cash Register & Expenses', 'Manual UPI Verification', 'Udhaar Ledger & CSV Export'],
};

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const AnalyticsToolsModules: React.FC<Props> = ({
  mode,
  state,
  lang = 'en',
  activeRole,
  isOfflineSimulated,
  onToggleOffline,
  actions,
  cloud,
}) => {
  // Reports state
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  // Staff & Audit state
  const [staffTab, setStaffTab] = useState<'staff' | 'audit'>('staff');
  const [auditQuery, setAuditQuery] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<StaffRole>('Cashier');
  const [newStaffPhone, setNewStaffPhone] = useState('');

  // Notes state
  const [noteQuery, setNoteQuery] = useState('');
  const [noteCatFilter, setNoteCatFilter] = useState<string>('All');
  const [noteOpen, setNoteOpen] = useState(false);
  const [editNoteId, setEditNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState<NoteItem['category']>('Shop Task');

  // Calculator state
  const [calcTab, setCalcTab] = useState<'basic' | 'shop'>('basic');
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [calcHistory, setCalcHistory] = useState<string[]>([]);
  // Shop calculator fields
  const [shopQty, setShopQty] = useState('5');
  const [shopRate, setShopRate] = useState('162');
  const [shopCost, setShopCost] = useState('138');
  const [shopDiscPct, setShopDiscPct] = useState('0');
  const [shopGstPct, setShopGstPct] = useState('5');
  const [shopCashGiven, setShopCashGiven] = useState('1000');

  // Calendar state
  const [calView, setCalView] = useState<'month' | 'week' | 'day'>('month');
  const [calAnchor, setCalAnchor] = useState(() => new Date());
  const [selectedYmd, setSelectedYmd] = useState(() => toYmd(new Date()));
  const [evOpen, setEvOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(() => toYmd(new Date()));
  const [evTime, setEvTime] = useState('11:00');
  const [evType, setEvType] = useState<CalendarEvent['type']>('Payment Due');
  const [evAmount, setEvAmount] = useState('');
  const [evNote, setEvNote] = useState('');

  // Settings state
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(state.settings);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [pickerRestoreBusy, setPickerRestoreBusy] = useState(false);
  const [pendingDriveRestore, setPendingDriveRestore] = useState<{
    fileName: string;
    data: PosAppState;
  } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSettingsDraft(state.settings);
  }, [state.settings]);

  // -------------------- REPORTS & ANALYTICS --------------------
  const reportStats = useMemo(() => {
    const now = new Date();
    const cutoff = new Date();
    if (reportPeriod === 'daily') {
      cutoff.setHours(0, 0, 0, 0);
    } else if (reportPeriod === 'weekly') {
      cutoff.setDate(now.getDate() - 6);
      cutoff.setHours(0, 0, 0, 0);
    } else {
      cutoff.setDate(now.getDate() - 29);
      cutoff.setHours(0, 0, 0, 0);
    }

    const bills = state.bills.filter((b) => new Date(b.createdAt) >= cutoff);
    const expenses = state.expenses.filter((e) => new Date(e.date) >= cutoff);

    const salesTotal = bills.reduce((s, b) => s + b.grandTotal, 0);
    const profitEst = bills.reduce((s, b) => s + b.estimatedProfit, 0);
    const cashSales = bills.reduce((s, b) => s + b.cashPaid, 0);
    const onlineSales = bills.reduce((s, b) => s + b.onlinePaid, 0);
    const udhaarSales = bills.reduce((s, b) => s + b.udhaarAdded, 0);
    const expenseTotal = expenses.reduce((s, e) => s + e.amount, 0);
    const stockValue = state.products.reduce((s, p) => s + p.stock * p.purchasePrice, 0);
    const totalDueReceivable =
      state.customers.reduce((s, c) => s + c.dueBalance, 0) +
      state.retailers.reduce((s, r) => s + r.dueBalance, 0);
    const totalSupplierPayable = state.suppliers.reduce((s, x) => s + x.dueBalance, 0);

    return {
      bills,
      salesTotal,
      profitEst,
      cashSales,
      onlineSales,
      udhaarSales,
      expenseTotal,
      stockValue,
      totalDueReceivable,
      totalSupplierPayable,
    };
  }, [state, reportPeriod]);

  if (mode === 'reports') {
    const handleExportReportCsv = () => {
      const headers = ['Invoice', 'Date', 'Party', 'Mode', 'Subtotal', 'Discounts', 'GST', 'Grand Total', 'Profit Est.'];
      const rows = reportStats.bills.map((b) => [
        b.invoiceNumber,
        new Date(b.createdAt).toLocaleString('en-IN'),
        b.partyName,
        b.paymentMode,
        b.subtotal,
        b.itemDiscountTotal + b.offerDiscountTotal,
        b.gstAmount,
        b.grandTotal,
        b.estimatedProfit,
      ]);
      exportToCsv(`shajahan-pos-report-${reportPeriod}.csv`, headers, rows);
    };

    return (
      <div className="px-3.5 py-3.5 space-y-4">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setReportPeriod(p)}
              className={`min-h-[38px] rounded-lg text-xs font-bold capitalize transition ${
                reportPeriod === p
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'text-orange-900/75 dark:text-slate-400'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="print-area space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-orange-500 dark:bg-orange-600 text-white p-3.5 shadow-sm shadow-orange-500/20">
              <div className="text-[11px] text-orange-100 capitalize">{reportPeriod} Sales</div>
              <div className="text-xl font-extrabold font-mono-num mt-0.5">
                {formatINR(reportStats.salesTotal)}
              </div>
              <div className="text-[11px] text-orange-50 mt-0.5">
                {reportStats.bills.length} invoices
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5">
              <div className="text-[11px] text-slate-500">Profit Estimate</div>
              <div className="text-xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
                {formatINR(reportStats.profitEst)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Estimate before expenses</div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-2 text-xs">
            <div className="font-bold text-slate-900 dark:text-slate-50 mb-1">
              Payment & Shop Financial Summary
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Cash Collected</span>
              <span className="font-mono-num font-bold">{formatINR(reportStats.cashSales)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Online / UPI (Paytm & Slice)</span>
              <span className="font-mono-num font-bold">{formatINR(reportStats.onlineSales)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Udhaar Sales Added</span>
              <span className="font-mono-num font-bold">{formatINR(reportStats.udhaarSales)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-orange-100 dark:border-slate-800">
              <span className="text-slate-500">Period Expenses</span>
              <span className="font-mono-num font-bold text-rose-700 dark:text-rose-400">
                -{formatINR(reportStats.expenseTotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Inventory Stock Valuation (Cost)</span>
              <span className="font-mono-num font-bold">{formatINR(reportStats.stockValue)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Total Customer/Retailer Due</span>
              <span className="font-mono-num font-bold text-rose-700 dark:text-rose-400">
                {formatINR(reportStats.totalDueReceivable)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Total Supplier Payable</span>
              <span className="font-mono-num font-bold text-amber-700 dark:text-amber-400">
                {formatINR(reportStats.totalSupplierPayable)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportReportCsv}
            className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-100 dark:bg-slate-800 border border-orange-200 dark:border-slate-700 text-orange-800 dark:text-orange-300 text-xs font-bold"
          >
            <Printer className="w-4 h-4" />
            Print Report
          </button>
        </div>
      </div>
    );
  }

  // -------------------- STAFF & AUDIT LOG --------------------
  if (mode === 'staff_audit') {
    const filteredAudit = state.auditLogs.filter((a) => {
      const q = auditQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        a.action.toLowerCase().includes(q) ||
        a.details.toLowerCase().includes(q) ||
        a.actorName.toLowerCase().includes(q) ||
        a.actorRole.toLowerCase().includes(q)
      );
    });

    const handleAddStaff = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newStaffName.trim()) return;
      actions.onAddStaff({
        name: newStaffName.trim(),
        role: newStaffRole,
        phone: newStaffPhone.trim() || 'Not configured',
        active: true,
      });
      setNewStaffName('');
      setNewStaffPhone('');
    };

    return (
      <div className="px-3.5 py-3.5 space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setStaffTab('staff')}
            className={`min-h-[38px] rounded-lg text-xs font-bold ${
              staffTab === 'staff'
                ? 'bg-orange-500 text-white shadow-xs'
                : 'text-orange-900/75 dark:text-slate-400'
            }`}
          >
            Staff & 5 Roles
          </button>
          <button
            type="button"
            onClick={() => setStaffTab('audit')}
            className={`min-h-[38px] rounded-lg text-xs font-bold ${
              staffTab === 'audit'
                ? 'bg-orange-500 text-white shadow-xs'
                : 'text-orange-900/75 dark:text-slate-400'
            }`}
          >
            Audit Log ({state.auditLogs.length})
          </button>
        </div>

        {staffTab === 'staff' ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-orange-100/70 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900 p-3 text-xs">
              <div className="font-bold text-orange-900 dark:text-orange-200">
                Active Session Role: {activeRole}
              </div>
              <ul className="mt-1.5 space-y-0.5 text-orange-800 dark:text-orange-300 list-disc pl-4">
                {ROLE_PERMISSIONS[activeRole].map((perm) => (
                  <li key={perm}>{perm}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              {state.staff.map((st) => (
                <div
                  key={st.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-50">{st.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {st.role} · {st.phone}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => actions.onToggleStaff(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      st.active
                        ? 'bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {st.active ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddStaff}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="text-xs font-bold">Add Staff Member</div>
              <input
                type="text"
                required
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="Staff Name"
                className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as StaffRole)}
                  className="min-h-[42px] px-2.5 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {(['Super Admin', 'Manager', 'Cashier', 'Stock Manager', 'Accountant'] as StaffRole[]).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <input
                  type="tel"
                  value={newStaffPhone}
                  onChange={(e) => setNewStaffPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <button type="submit" className="w-full min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold">
                Add Staff
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Search audit logs..."
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>

            <div className="space-y-2">
              {[...filteredAudit]
                .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                .slice(0, 50)
                .map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {log.action} · {log.entityType}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono-num">
                        {new Date(log.timestamp).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">{log.details}</div>
                    <div className="text-[10px] text-slate-500">
                      By {log.actorName} ({log.actorRole}) · {new Date(log.timestamp).toLocaleDateString('en-IN')}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------- NOTES & REMINDERS --------------------
  if (mode === 'notes') {
    const filteredNotes = [...state.notes]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
      .filter((n) => {
        if (noteCatFilter !== 'All' && n.category !== noteCatFilter) return false;
        const q = noteQuery.trim().toLowerCase();
        if (!q) return true;
        return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
      });

    const handleSubmitNote = (e: React.FormEvent) => {
      e.preventDefault();
      if (!noteTitle.trim()) return;
      actions.onSaveNote(
        {
          title: noteTitle.trim(),
          content: noteContent.trim(),
          category: noteCategory,
          pinned: false,
          completed: false,
        },
        editNoteId || undefined
      );
      setNoteOpen(false);
    };

    return (
      <div className="px-3.5 py-3.5 space-y-3.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={noteQuery}
            onChange={(e) => setNoteQuery(e.target.value)}
            placeholder="Search notes..."
            className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
          <button
            type="button"
            onClick={() => {
              setEditNoteId(null);
              setNoteTitle('');
              setNoteContent('');
              setNoteCategory('Shop Task');
              setNoteOpen(true);
            }}
            className="min-h-[44px] px-3.5 inline-flex items-center gap-1 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {['All', 'Shop Task', 'Stock Order', 'Payment Follow-up', 'General'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setNoteCatFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                noteCatFilter === cat
                  ? 'bg-orange-500 text-white'
                  : 'bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {filteredNotes.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-2 ${
                n.completed ? 'opacity-65' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => actions.onToggleNoteComplete(n.id)}
                  className="flex items-start gap-2 text-left min-w-0 flex-1"
                >
                  {n.completed ? (
                    <CheckCircle2 className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className={`text-sm font-bold ${n.completed ? 'line-through' : ''}`}>
                      {n.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{n.category}</div>
                    {n.content && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{n.content}</p>
                    )}
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => actions.onToggleNotePin(n.id)}
                    aria-label={`Pin note ${n.title}`}
                    className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg ${
                      n.pinned ? 'text-orange-600 bg-orange-100 dark:bg-orange-950/40' : 'text-slate-400'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.onDeleteNote(n.id)}
                    aria-label={`Delete note ${n.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <BottomSheet open={noteOpen} onClose={() => setNoteOpen(false)} title="New Shop Note">
          <form onSubmit={handleSubmitNote} className="space-y-3">
            <div>
              <label htmlFor="note-title" className="block text-xs font-bold mb-1">Title *</label>
              <input
                id="note-title"
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label htmlFor="note-cat" className="block text-xs font-bold mb-1">Category</label>
              <select
                id="note-cat"
                value={noteCategory}
                onChange={(e) => setNoteCategory(e.target.value as NoteItem['category'])}
                className="w-full min-h-[44px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="Shop Task">Shop Task</option>
                <option value="Stock Order">Stock Order</option>
                <option value="Payment Follow-up">Payment Follow-up</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label htmlFor="note-body" className="block text-xs font-bold mb-1">Details</label>
              <textarea
                id="note-body"
                rows={3}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                className="w-full p-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button type="submit" className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold">
              Save Note
            </button>
          </form>
        </BottomSheet>
      </div>
    );
  }

  // -------------------- BUILT-IN CALCULATOR (BASIC + SHOP) --------------------
  if (mode === 'calculator') {
    const pressKey = (k: string) => {
      if (k === 'C') {
        setCalcDisplay('0');
        return;
      }
      if (k === '⌫') {
        setCalcDisplay((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
        return;
      }
      if (k === '=') {
        try {
          // Safe arithmetic parser: only digits, operators, decimals, spaces
          const expr = calcDisplay.replace(/×/g, '*').replace(/÷/g, '/');
          if (!/^[0-9+\-*/.() ]+$/.test(expr)) return;
          // eslint-disable-next-line no-new-func
          const result = Function(`"use strict"; return (${expr})`)();
          if (typeof result === 'number' && Number.isFinite(result)) {
            const rounded = Math.round(result * 10000) / 10000;
            setCalcHistory((prev) => [`${calcDisplay} = ${rounded}`, ...prev].slice(0, 8));
            setCalcDisplay(String(rounded));
          }
        } catch {
          setCalcDisplay('Error');
        }
        return;
      }
      setCalcDisplay((prev) => {
        if (prev === '0' || prev === 'Error') {
          return ['+', '-', '×', '÷', '.'].includes(k) ? `0${k}` : k;
        }
        return prev + k;
      });
    };

    const sq = Math.max(0, Number(shopQty) || 0);
    const sr = Math.max(0, Number(shopRate) || 0);
    const sc = Math.max(0, Number(shopCost) || 0);
    const sd = Math.min(100, Math.max(0, Number(shopDiscPct) || 0));
    const sg = Math.max(0, Number(shopGstPct) || 0);
    const cashGiven = Math.max(0, Number(shopCashGiven) || 0);

    const gross = roundCurrency(sq * sr);
    const discAmt = roundCurrency((gross * sd) / 100);
    const netBeforeGst = roundCurrency(gross - discAmt);
    const gstAmt = roundCurrency((netBeforeGst * sg) / 100);
    const finalPayable = roundCurrency(netBeforeGst + gstAmt);
    const totalCost = roundCurrency(sq * sc);
    const profit = roundCurrency(netBeforeGst - totalCost);
    const marginPct = netBeforeGst > 0 ? roundCurrency((profit / netBeforeGst) * 100) : 0;
    const changeBack = cashGiven > finalPayable ? roundCurrency(cashGiven - finalPayable) : 0;

    return (
      <div className="px-3.5 py-3.5 space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setCalcTab('basic')}
            className={`min-h-[40px] rounded-lg text-xs font-bold ${
              calcTab === 'basic'
                ? 'bg-orange-500 text-white shadow-xs'
                : 'text-orange-900/75 dark:text-slate-400'
            }`}
          >
            Basic Calculator
          </button>
          <button
            type="button"
            onClick={() => setCalcTab('shop')}
            className={`min-h-[40px] rounded-lg text-xs font-bold ${
              calcTab === 'shop'
                ? 'bg-orange-500 text-white shadow-xs'
                : 'text-orange-900/75 dark:text-slate-400'
            }`}
          >
            Shop Calculator
          </button>
        </div>

        {calcTab === 'basic' ? (
          <div className="space-y-3">
            <div className="rounded-2xl bg-slate-900 text-white p-4 text-right">
              <div className="text-[11px] text-slate-400 min-h-[16px] font-mono-num truncate">
                {calcHistory[0] || ''}
              </div>
              <div className="text-3xl font-extrabold font-mono-num tracking-tight break-all mt-1">
                {calcDisplay}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {['C', '⌫', '÷', '×', '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '=', '0', '00', '.'].map(
                (key) => {
                  const isOp = ['÷', '×', '-', '+', '='].includes(key);
                  const isClear = key === 'C' || key === '⌫';
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => pressKey(key)}
                      className={`min-h-[54px] rounded-2xl text-lg font-bold font-mono-num active:scale-95 transition ${
                        key === '='
                          ? 'bg-orange-500 hover:bg-orange-600 text-white row-span-1'
                          : isOp
                          ? 'bg-orange-100 dark:bg-slate-800 text-orange-700 dark:text-orange-400 border border-orange-200/70 dark:border-slate-700'
                          : isClear
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900'
                          : 'bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 text-slate-900 dark:text-white'
                      }`}
                    >
                      {key}
                    </button>
                  );
                }
              )}
            </div>

            {calcHistory.length > 0 && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                <div className="flex justify-between items-center text-xs font-bold text-slate-500">
                  <span>Calculation History</span>
                  <button type="button" onClick={() => setCalcHistory([])} className="text-rose-600">
                    Clear
                  </button>
                </div>
                {calcHistory.map((h, i) => (
                  <div key={i} className="text-xs font-mono-num text-slate-700 dark:text-slate-300">
                    {h}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sc-qty" className="block text-[11px] font-bold mb-1">Quantity</label>
                <input id="sc-qty" type="number" value={shopQty} onChange={(e) => setShopQty(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num text-sm" />
              </div>
              <div>
                <label htmlFor="sc-rate" className="block text-[11px] font-bold mb-1">Selling Rate (₹)</label>
                <input id="sc-rate" type="number" value={shopRate} onChange={(e) => setShopRate(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num text-sm" />
              </div>
              <div>
                <label htmlFor="sc-cost" className="block text-[11px] font-bold mb-1">Purchase Cost (₹)</label>
                <input id="sc-cost" type="number" value={shopCost} onChange={(e) => setShopCost(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num text-sm" />
              </div>
              <div>
                <label htmlFor="sc-disc" className="block text-[11px] font-bold mb-1">Discount (%)</label>
                <input id="sc-disc" type="number" value={shopDiscPct} onChange={(e) => setShopDiscPct(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num text-sm" />
              </div>
              <div>
                <label htmlFor="sc-gst" className="block text-[11px] font-bold mb-1">GST (%)</label>
                <input id="sc-gst" type="number" value={shopGstPct} onChange={(e) => setShopGstPct(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num text-sm" />
              </div>
              <div>
                <label htmlFor="sc-cash" className="block text-[11px] font-bold mb-1">Cash Given (₹)</label>
                <input id="sc-cash" type="number" value={shopCashGiven} onChange={(e) => setShopCashGiven(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num text-sm" />
              </div>
            </div>

            <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span>Qty × Rate</span><span className="font-mono-num font-bold">{formatINR(gross)}</span></div>
              <div className="flex justify-between text-emerald-300"><span>Discount ({sd}%)</span><span className="font-mono-num font-bold">-{formatINR(discAmt)}</span></div>
              <div className="flex justify-between"><span>GST ({sg}%)</span><span className="font-mono-num font-bold">+{formatINR(gstAmt)}</span></div>
              <div className="flex justify-between text-base font-extrabold pt-2 border-t border-slate-700">
                <span>Payable Total</span>
                <span className="font-mono-num">{formatINR(finalPayable)}</span>
              </div>
              <div className="flex justify-between text-emerald-300 pt-1">
                <span>Est. Profit & Margin</span>
                <span className="font-mono-num font-bold">{formatINR(profit)} ({marginPct}%)</span>
              </div>
              <div className="flex justify-between text-amber-300">
                <span>Change to Return</span>
                <span className="font-mono-num font-bold">{formatINR(changeBack)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------- SHOP CALENDAR (MONTH / WEEK / DAY) --------------------
  if (mode === 'calendar') {
    const year = calAnchor.getFullYear();
    const month = calAnchor.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const startWeekday = firstDayOfMonth.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const monthCells: (string | null)[] = [];
    for (let i = 0; i < startWeekday; i++) monthCells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      monthCells.push(toYmd(new Date(year, month, d)));
    }

    const weekDays: string[] = [];
    const selDateObj = new Date(`${selectedYmd}T00:00:00`);
    const sundayOffset = selDateObj.getDay();
    for (let i = 0; i < 7; i++) {
      const d = new Date(selDateObj);
      d.setDate(selDateObj.getDate() - sundayOffset + i);
      weekDays.push(toYmd(d));
    }

    const visibleEvents =
      calView === 'day'
        ? state.calendarEvents.filter((e) => e.date === selectedYmd)
        : calView === 'week'
        ? state.calendarEvents.filter((e) => weekDays.includes(e.date))
        : state.calendarEvents.filter((e) => e.date.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`));

    const handleAddEvent = (e: React.FormEvent) => {
      e.preventDefault();
      if (!evTitle.trim()) return;
      actions.onAddCalendarEvent({
        title: evTitle.trim(),
        date: evDate,
        time: evTime,
        type: evType,
        amount: evAmount.trim() ? Number(evAmount) : undefined,
        note: evNote.trim(),
        completed: false,
      });
      setEvTitle('');
      setEvAmount('');
      setEvNote('');
      setEvOpen(false);
    };

    return (
      <div className="px-3.5 py-3.5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 flex-1">
            {(['month', 'week', 'day'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setCalView(v)}
                className={`min-h-[36px] rounded-lg text-xs font-bold capitalize ${
                  calView === v
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'text-orange-900/75 dark:text-slate-400'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setEvDate(selectedYmd);
              setEvOpen(true);
            }}
            className="min-h-[42px] px-3 inline-flex items-center gap-1 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>

        {/* Month Header & Grid */}
        {calView === 'month' && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setCalAnchor(new Date(year, month - 1, 1))}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-orange-50 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-bold">
                {calAnchor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setCalAnchor(new Date(year, month + 1, 1))}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-orange-50 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-500 mb-1">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthCells.map((ymd, i) => {
                if (!ymd) return <div key={i} className="h-9" />;
                const hasEv = state.calendarEvents.some((e) => e.date === ymd);
                const selected = ymd === selectedYmd;
                return (
                  <button
                    key={ymd}
                    type="button"
                    onClick={() => setSelectedYmd(ymd)}
                    className={`h-9 rounded-lg flex flex-col items-center justify-center text-xs font-mono-num font-semibold ${
                      selected
                        ? 'bg-orange-500 text-white'
                        : hasEv
                        ? 'bg-orange-100 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{Number(ymd.slice(8))}</span>
                    {hasEv && (
                      <span
                        className={`w-1 h-1 rounded-full ${selected ? 'bg-white' : 'bg-orange-500'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {calView === 'week' && (
          <div className="grid grid-cols-7 gap-1">
            {weekDays.map((ymd) => {
              const dt = new Date(`${ymd}T00:00:00`);
              const selected = ymd === selectedYmd;
              return (
                <button
                  key={ymd}
                  type="button"
                  onClick={() => setSelectedYmd(ymd)}
                  className={`py-2 rounded-xl text-center ${
                    selected
                      ? 'bg-orange-500 text-white'
                      : 'bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800'
                  }`}
                >
                  <div className="text-[10px]">
                    {dt.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2)}
                  </div>
                  <div className="text-xs font-bold font-mono-num">{dt.getDate()}</div>
                </button>
              );
            })}
          </div>
        )}

        {/* Events List */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-500">
            {calView === 'day'
              ? `Reminders on ${selectedYmd}`
              : calView === 'week'
              ? 'This Week Reminders'
              : 'This Month Reminders'}{' '}
            ({visibleEvents.length})
          </div>
          {visibleEvents.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 text-center text-xs text-slate-500">
              No reminders scheduled for this period.
            </div>
          ) : (
            visibleEvents
              .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
              .map((ev) => (
                <div
                  key={ev.id}
                  className={`rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 ${
                    ev.completed ? 'opacity-60' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => actions.onToggleCalendarEvent(ev.id)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                  >
                    {ev.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className={`text-xs font-bold ${ev.completed ? 'line-through' : ''}`}>
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ev.date} · {ev.time} · {ev.type}
                      </div>
                      {ev.amount ? (
                        <div className="text-xs font-mono-num font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {formatINR(ev.amount)}
                        </div>
                      ) : null}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.onDeleteCalendarEvent(ev.id)}
                    aria-label={`Delete reminder ${ev.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
          )}
        </div>

        <BottomSheet open={evOpen} onClose={() => setEvOpen(false)} title="Add Payment / Shop Reminder">
          <form onSubmit={handleAddEvent} className="space-y-3">
            <div>
              <label htmlFor="ev-title" className="block text-xs font-bold mb-1">Reminder Title *</label>
              <input
                id="ev-title"
                type="text"
                required
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="e.g. Supplier payment due"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="ev-date" className="block text-xs font-bold mb-1">Date</label>
                <input id="ev-date" type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              </div>
              <div>
                <label htmlFor="ev-time" className="block text-xs font-bold mb-1">Time</label>
                <input id="ev-time" type="time" value={evTime} onChange={(e) => setEvTime(e.target.value)} className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="ev-type" className="block text-xs font-bold mb-1">Type</label>
                <select id="ev-type" value={evType} onChange={(e) => setEvType(e.target.value as CalendarEvent['type'])} className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  <option value="Payment Due">Payment Due</option>
                  <option value="Supplier Delivery">Supplier Delivery</option>
                  <option value="Shop Reminder">Shop Reminder</option>
                  <option value="Tax / Bill">Tax / Bill</option>
                </select>
              </div>
              <div>
                <label htmlFor="ev-amt" className="block text-xs font-bold mb-1">Amount ₹ (Optional)</label>
                <input id="ev-amt" type="number" min={0} value={evAmount} onChange={(e) => setEvAmount(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num" />
              </div>
            </div>
            <input type="text" value={evNote} onChange={(e) => setEvNote(e.target.value)} placeholder="Notes" className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
            <button type="submit" className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold">
              Save Reminder
            </button>
          </form>
        </BottomSheet>
      </div>
    );
  }

  // -------------------- SETTINGS & OFFLINE SYNC MANAGER --------------------
  const pendingQueue = state.syncQueue.filter((q) => q.status === 'pending');

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    actions.onUpdateSettings({
      ...settingsDraft,
      phone: settingsDraft.phone.trim() || 'Not configured',
      gstin: settingsDraft.gstin.trim() || 'Not configured',
      fssaiNo: settingsDraft.fssaiNo.trim() || 'Not configured',
    });
    setSettingsSavedMsg('Settings saved to IndexedDB.');
    setTimeout(() => setSettingsSavedMsg(''), 2500);
  };

  const handleDownloadBackup = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shajahan-pos-backup-${toYmd(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.bills)) {
          actions.onRestoreBackup(parsed);
          setSettingsSavedMsg('Backup restored successfully.');
        } else {
          setSettingsSavedMsg('Invalid backup JSON format.');
        }
      } catch {
        setSettingsSavedMsg('Failed to parse backup file.');
      }
    };
    reader.readAsText(file);
  };

  const handlePickDriveBackup = async () => {
    if (!cloud || cloud.isOffline) {
      setSettingsSavedMsg('Go online to pick a backup file from Google Drive.');
      return;
    }
    if (!cloud.accessToken) {
      setSettingsSavedMsg('Sign in with Google above to access Google Picker.');
      return;
    }
    setPickerRestoreBusy(true);
    setSettingsSavedMsg('');
    try {
      const result = await openGooglePicker({
        accessToken: cloud.accessToken,
        mode: 'json_backup',
        title: 'Select POS JSON Backup from Google Drive',
      });
      if (result.action !== 'picked' || result.docs.length === 0) return;
      const picked = result.docs[0];
      const rawText = await downloadDriveFileText(cloud.accessToken, picked.id);
      const parsed = JSON.parse(rawText);
      if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.bills)) {
        setPendingDriveRestore({ fileName: picked.name, data: parsed as PosAppState });
      } else {
        setSettingsSavedMsg(`"${picked.name}" is not a valid POS backup JSON file.`);
      }
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        cloud.onAuthExpired();
        setSettingsSavedMsg(err.message);
      } else {
        setSettingsSavedMsg(
          err instanceof Error ? err.message : 'Failed to load backup from Google Drive.'
        );
      }
    } finally {
      setPickerRestoreBusy(false);
    }
  };

  return (
    <div className="px-3.5 py-3.5 space-y-4">
      {/* Firebase Cloud Sync & Google Account */}
      {cloud && <CloudSyncCard cloud={cloud} />}

      {/* Custom Store / App Logo Upload & Management */}
      <StoreLogoManager
        logo={state.settings.logo}
        storeName={state.settings.storeName}
        lang={lang}
        onSaveLogo={actions.onSaveStoreLogo}
        onResetLogo={actions.onResetStoreLogo}
      />

      {/* PWA Install Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-2.5">
        <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
          Install Android PWA
        </div>
        <PWAInstallButton />
      </div>

      {/* Store Profile Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-3"
      >
        <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
          Store Profile & Printer Setup
        </div>

        {settingsSavedMsg && (
          <div className="rounded-xl bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-900 px-3 py-2 text-xs font-semibold text-orange-800 dark:text-orange-200">
            {settingsSavedMsg}
          </div>
        )}

        <div>
          <label htmlFor="set-name" className="block text-xs font-bold mb-1">Store Name</label>
          <input
            id="set-name"
            type="text"
            value={settingsDraft.storeName}
            onChange={(e) => setSettingsDraft({ ...settingsDraft, storeName: e.target.value })}
            className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
        </div>

        <div>
          <label htmlFor="set-loc" className="block text-xs font-bold mb-1">Location</label>
          <input
            id="set-loc"
            type="text"
            value={settingsDraft.location}
            onChange={(e) => setSettingsDraft({ ...settingsDraft, location: e.target.value })}
            className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="set-phone" className="block text-xs font-bold mb-1">Phone</label>
            <input
              id="set-phone"
              type="text"
              value={settingsDraft.phone}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, phone: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
          <div>
            <label htmlFor="set-gstin" className="block text-xs font-bold mb-1">GSTIN</label>
            <input
              id="set-gstin"
              type="text"
              value={settingsDraft.gstin}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, gstin: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="set-paytm" className="block text-xs font-bold mb-1">Paytm UPI ID</label>
            <input
              id="set-paytm"
              type="text"
              value={settingsDraft.paytmUpiId}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, paytmUpiId: e.target.value })}
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
            />
          </div>
          <div>
            <label htmlFor="set-slice" className="block text-xs font-bold mb-1">Slice UPI ID</label>
            <input
              id="set-slice"
              type="text"
              value={settingsDraft.sliceUpiId}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, sliceUpiId: e.target.value })}
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="set-printer" className="block text-xs font-bold mb-1">Thermal Printer Width</label>
            <select
              id="set-printer"
              value={settingsDraft.printerWidth}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, printerWidth: e.target.value as PrinterWidth })
              }
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="58mm">58mm Thermal Roll</option>
              <option value="80mm">80mm Thermal Roll</option>
              <option value="A4">A4 Sheet</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-gst-rate" className="block text-xs font-bold mb-1">Default GST (%)</label>
            <input
              id="set-gst-rate"
              type="number"
              min={0}
              max={28}
              value={settingsDraft.defaultGstRate}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, defaultGstRate: Number(e.target.value) || 0 })
              }
              className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
            />
          </div>
        </div>

        {/* Show Logo on Receipt Toggle */}
        <label className="flex items-center justify-between gap-3 rounded-xl bg-orange-50/70 dark:bg-slate-950 border border-orange-200/70 dark:border-slate-800 px-3 py-2.5 cursor-pointer">
          <div>
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              {t(lang, 'showLogoOnReceipt')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Print store logo at the top of 58mm, 80mm &amp; A4 bills
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(settingsDraft.showLogoOnReceipt)}
            onChange={(e) =>
              setSettingsDraft({ ...settingsDraft, showLogoOnReceipt: e.target.checked })
            }
            aria-label="Show Logo on Receipt"
            className="w-5 h-5 rounded accent-orange-500 shrink-0"
          />
        </label>

        <button type="submit" className="w-full min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold transition">
          Save Store Settings
        </button>
      </form>

      {/* Offline Sync Manager */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-bold">Offline Sync Manager</div>
            <div className="text-xs text-slate-500">
              All records persisted in IndexedDB · {pendingQueue.length} pending sync
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleOffline}
            className="px-3 py-1.5 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/70 dark:bg-slate-800 text-orange-800 dark:text-orange-300 text-xs font-bold"
          >
            {isOfflineSimulated ? 'Go Online' : 'Test Offline'}
          </button>
        </div>

        <button
          type="button"
          disabled={isOfflineSimulated || pendingQueue.length === 0}
          onClick={actions.onSyncNow}
          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-bold"
        >
          <RefreshCw className="w-4 h-4" />
          Flush Pending Sync Queue ({pendingQueue.length})
        </button>
      </div>

      {/* JSON Backup & Restore */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-2.5">
        <div className="text-sm font-bold">JSON Backup &amp; Restore</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Includes products, bills, customers, Udhaar khata, settings &amp; your custom store logo.
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
          >
            <Download className="w-4 h-4" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/60 dark:bg-slate-800 text-orange-800 dark:text-orange-200 text-xs font-bold"
          >
            <Upload className="w-4 h-4" />
            Restore JSON
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json"
            onChange={handleRestoreFile}
            className="hidden"
          />
        </div>
        {cloud && (
          <button
            type="button"
            disabled={cloud.isOffline || pickerRestoreBusy}
            onClick={() => void handlePickDriveBackup()}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-200 dark:border-orange-900 bg-orange-100/70 dark:bg-orange-950/40 disabled:opacity-50 text-orange-800 dark:text-orange-300 text-xs font-bold"
          >
            <FolderSearch className="w-4 h-4" />
            {pickerRestoreBusy
              ? 'Opening Google Picker...'
              : 'Pick Backup from Google Drive (Picker)'}
          </button>
        )}
        {activeRole === 'Super Admin' && (
          <button
            type="button"
            onClick={actions.onResetSampleData}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-900 bg-orange-50/40 dark:bg-slate-950 text-xs font-bold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Load Fresh Sample Demo Data
          </button>
        )}
      </div>

      {/* DANGER ZONE — SECURE FACTORY RESET (SUPER ADMIN / OWNER ONLY) */}
      <FactoryResetSection
        activeRole={activeRole}
        lang={lang}
        isCloudSignedIn={Boolean(cloud?.user)}
        onDownloadBackup={handleDownloadBackup}
        onExecuteFactoryReset={actions.onFactoryReset}
        onShowFeedback={(msg) => {
          setSettingsSavedMsg(msg);
          setTimeout(() => setSettingsSavedMsg(''), 3000);
        }}
      />

      {/* Explicit Confirmation Sheet before Restoring Drive JSON Backup */}
      <BottomSheet
        open={Boolean(pendingDriveRestore)}
        onClose={() => setPendingDriveRestore(null)}
        title="Restore Backup from Google Drive?"
        subtitle="This replaces current local POS records"
      >
        {pendingDriveRestore && (
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-bold">File: {pendingDriveRestore.fileName}</div>
              <div>Products: {pendingDriveRestore.data.products.length}</div>
              <div>Bills: {pendingDriveRestore.data.bills.length}</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPendingDriveRestore(null)}
                className="min-h-[44px] rounded-xl border border-orange-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  actions.onRestoreBackup(pendingDriveRestore.data);
                  setSettingsSavedMsg(`Restored "${pendingDriveRestore.fileName}" from Google Drive.`);
                  setPendingDriveRestore(null);
                }}
                className="min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
              >
                Confirm Restore
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
