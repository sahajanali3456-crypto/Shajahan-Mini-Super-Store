import React, { useMemo } from 'react';
import {
  Receipt,
  PackagePlus,
  ShoppingBag,
  Wallet,
  Calculator,
  StickyNote,
  AlertTriangle,
  ChevronRight,
  CalendarClock,
  Pin,
  TrendingUp,
} from 'lucide-react';
import { Bill, Language, MainTab, PosAppState, StaffRole, SubModule } from '../types';
import { formatINR } from '../utils/billing';
import { t } from '../utils/i18n';

interface HomeViewProps {
  state: PosAppState;
  lang: Language;
  activeRole: StaffRole;
  onNavigateTab: (tab: MainTab) => void;
  onOpenModule: (mod: SubModule) => void;
  onStartNewBill: () => void;
  onQuickAddProduct: () => void;
  onViewReceipt: (bill: Bill) => void;
}

function isSameLocalDay(iso: string, refDate: Date): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  lang,
  activeRole,
  onNavigateTab,
  onOpenModule,
  onStartNewBill,
  onQuickAddProduct,
  onViewReceipt,
}) => {
  const today = useMemo(() => new Date(), []);

  const kpis = useMemo(() => {
    const todaysBills = state.bills.filter((b) => isSameLocalDay(b.createdAt, today));
    const todaysSales = todaysBills.reduce((s, b) => s + b.grandTotal, 0);
    const todaysProfitEst = todaysBills.reduce((s, b) => s + b.estimatedProfit, 0);
    const lowStockProducts = state.products.filter((p) => p.stock <= p.minStock);
    const cashInHand =
      state.cashRegister.openingCash +
      state.cashRegister.cashSalesToday +
      state.cashRegister.cashUdhaarCollected -
      state.cashRegister.cashExpensesToday -
      state.cashRegister.cashPurchasesToday -
      state.cashRegister.cashRefundsToday;
    const totalCustomerDue = state.customers.reduce((s, c) => s + c.dueBalance, 0);
    const totalRetailerDue = state.retailers.reduce((s, r) => s + r.dueBalance, 0);

    return {
      todaysSales,
      todaysBillsCount: todaysBills.length,
      todaysProfitEst,
      totalProducts: state.products.length,
      lowStockProducts,
      cashInHand,
      totalDue: totalCustomerDue + totalRetailerDue,
    };
  }, [state, today]);

  // Last 7 days daily sales chart
  const dailyChart = useMemo(() => {
    const days: { label: string; amount: number; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const amount = state.bills
        .filter((b) => isSameLocalDay(b.createdAt, d))
        .reduce((sum, b) => sum + b.grandTotal, 0);
      const label = d.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 3);
      days.push({ label, amount, isToday: i === 0 });
    }
    const maxVal = Math.max(100, ...days.map((d) => d.amount));
    return { days, maxVal };
  }, [state.bills]);

  const recentBills = useMemo(
    () => [...state.bills].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5),
    [state.bills]
  );

  const pinnedNotes = useMemo(
    () => state.notes.filter((n) => n.pinned && !n.completed).slice(0, 3),
    [state.notes]
  );

  const upcomingEvents = useMemo(
    () =>
      [...state.calendarEvents]
        .filter((e) => !e.completed)
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
        .slice(0, 3),
    [state.calendarEvents]
  );

  const canSeeProfit = activeRole !== 'Cashier' && activeRole !== 'Stock Manager';

  return (
    <div className="px-3.5 py-3.5 space-y-5">
      {/* Primary Store Summary Strip */}
      <section aria-label="Store Key Metrics">
        <div className="grid grid-cols-2 gap-2.5">
          {/* Today's Sales (Focal KPI) */}
          <button
            type="button"
            onClick={() => onOpenModule('reports')}
            className="text-left rounded-2xl bg-orange-500 hover:bg-orange-600 dark:bg-orange-600 text-white p-3.5 shadow-sm shadow-orange-500/20 active:scale-[0.98] transition"
          >
            <div className="text-[11px] font-medium text-orange-100">
              {t(lang, 'todaysSales')}
            </div>
            <div className="mt-1 text-xl font-extrabold font-mono-num tracking-tight">
              {formatINR(kpis.todaysSales)}
            </div>
            <div className="mt-1 text-[11px] text-orange-50/95">
              {kpis.todaysBillsCount} {kpis.todaysBillsCount === 1 ? 'bill' : 'bills'} today
            </div>
          </button>

          {/* Today's Profit Estimate */}
          <button
            type="button"
            onClick={() => onOpenModule('reports')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 active:scale-[0.98] transition"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'profitEstimate')}
            </div>
            <div className="mt-1 text-xl font-extrabold font-mono-num text-slate-900 dark:text-slate-50">
              {canSeeProfit ? formatINR(kpis.todaysProfitEst) : 'Restricted'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {canSeeProfit ? 'Estimate · Excl. overheads' : `${activeRole} view`}
            </div>
          </button>

          {/* Total Products */}
          <button
            type="button"
            onClick={() => onNavigateTab('products')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 active:scale-[0.98] transition"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'totalProducts')}
            </div>
            <div className="mt-1 text-lg font-bold font-mono-num text-slate-900 dark:text-slate-50">
              {kpis.totalProducts}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Active catalog
            </div>
          </button>

          {/* Low Stock */}
          <button
            type="button"
            onClick={() => onOpenModule('inventory')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 active:scale-[0.98] transition"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'lowStock')}
            </div>
            <div className={`mt-1 text-lg font-bold font-mono-num ${kpis.lowStockProducts.length > 0 ? 'text-orange-600 dark:text-orange-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {kpis.lowStockProducts.length}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Needs reorder
            </div>
          </button>

          {/* Cash in Hand */}
          <button
            type="button"
            onClick={() => onOpenModule('cash_expenses')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 active:scale-[0.98] transition"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'cashInHand')}
            </div>
            <div className="mt-1 text-lg font-bold font-mono-num text-slate-900 dark:text-slate-50">
              {formatINR(kpis.cashInHand)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Drawer balance
            </div>
          </button>

          {/* Total Due */}
          <button
            type="button"
            onClick={() => onOpenModule('udhaar')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 active:scale-[0.98] transition"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'totalDue')}
            </div>
            <div className={`mt-1 text-lg font-bold font-mono-num ${kpis.totalDue > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-50'}`}>
              {formatINR(kpis.totalDue)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Customer & Retailer
            </div>
          </button>
        </div>
      </section>

      {/* 6 Quick Actions */}
      <section aria-label={t(lang, 'quickActions')}>
        <h2 className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2.5">
          {t(lang, 'quickActions')}
        </h2>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onStartNewBill}
            className="min-h-[76px] flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-orange-100 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-900/70 text-orange-700 dark:text-orange-300 px-2 py-2.5 active:scale-95 transition"
          >
            <Receipt className="w-5 h-5" />
            <span className="text-xs font-semibold whitespace-nowrap">{t(lang, 'newBill')}</span>
          </button>

          <button
            type="button"
            onClick={onQuickAddProduct}
            className="min-h-[76px] flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-2 py-2.5 active:scale-95 transition"
          >
            <PackagePlus className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            <span className="text-xs font-semibold whitespace-nowrap">{t(lang, 'addProduct')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModule('purchase')}
            className="min-h-[76px] flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-2 py-2.5 active:scale-95 transition"
          >
            <ShoppingBag className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-semibold whitespace-nowrap">{t(lang, 'purchase')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModule('cash_expenses')}
            className="min-h-[76px] flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-2 py-2.5 active:scale-95 transition"
          >
            <Wallet className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            <span className="text-xs font-semibold whitespace-nowrap">{t(lang, 'addExpense')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModule('calculator')}
            className="min-h-[76px] flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-2 py-2.5 active:scale-95 transition"
          >
            <Calculator className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <span className="text-xs font-semibold whitespace-nowrap">{t(lang, 'calculator')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModule('notes')}
            className="min-h-[76px] flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-2 py-2.5 active:scale-95 transition"
          >
            <StickyNote className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            <span className="text-xs font-semibold whitespace-nowrap">{t(lang, 'notes')}</span>
          </button>
        </div>
      </section>

      {/* Compact Daily Sales Bar Chart */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              {t(lang, 'dailySales7d')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenModule('reports')}
            className="text-xs font-semibold text-orange-600 dark:text-orange-400"
          >
            {t(lang, 'viewAll')}
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1.5 items-end h-28 pt-3">
          {dailyChart.days.map((day, idx) => {
            const pct = Math.max(8, Math.round((day.amount / dailyChart.maxVal) * 100));
            return (
              <div key={idx} className="flex flex-col items-center justify-end h-full gap-1">
                <span className="text-[9px] font-mono-num text-slate-500 dark:text-slate-400">
                  {day.amount > 0 ? `₹${Math.round(day.amount)}` : '0'}
                </span>
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-6 rounded-t-md transition-all ${
                      day.isToday
                        ? 'bg-orange-500 dark:bg-orange-400'
                        : 'bg-orange-200 dark:bg-slate-700'
                    }`}
                  />
                </div>
                <span
                  className={`text-[10px] font-semibold ${
                    day.isToday
                      ? 'text-orange-700 dark:text-orange-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Low Stock Alerts */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-3 border-b border-orange-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              {t(lang, 'lowStockAlerts')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenModule('inventory')}
            className="text-xs font-semibold text-orange-600 dark:text-orange-400"
          >
            {t(lang, 'viewAll')}
          </button>
        </div>

        {kpis.lowStockProducts.length === 0 ? (
          <div className="px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400">
            All items are sufficiently stocked.
          </div>
        ) : (
          <div className="divide-y divide-orange-100/80 dark:divide-slate-800">
            {kpis.lowStockProducts.slice(0, 4).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenModule('purchase')}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-orange-50/50 dark:hover:bg-slate-800/50 transition"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {lang === 'bn' && p.nameBn ? p.nameBn : p.nameEn}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {p.category} · Min {p.minStock} {p.unit}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <span
                    className={`text-xs font-bold font-mono-num ${
                      p.stock === 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-orange-700 dark:text-orange-400'
                    }`}
                  >
                    {p.stock === 0 ? 'Out of stock' : `${p.stock} left`}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Recent Transactions */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-3 border-b border-orange-100 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            {t(lang, 'recentTransactions')}
          </h2>
          <button
            type="button"
            onClick={() => onOpenModule('payments')}
            className="text-xs font-semibold text-orange-600 dark:text-orange-400"
          >
            {t(lang, 'viewAll')}
          </button>
        </div>

        <div className="divide-y divide-orange-100/80 dark:divide-slate-800">
          {recentBills.map((bill) => (
            <button
              key={bill.id}
              type="button"
              onClick={() => onViewReceipt(bill)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-orange-50/50 dark:hover:bg-slate-800/50 transition"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {bill.invoiceNumber} · {bill.partyName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {bill.paymentMode} · {bill.items.length} items ·{' '}
                  {new Date(bill.createdAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-50">
                  {formatINR(bill.grandTotal)}
                </span>
                <ChevronRight className="w-4 h-4 text-orange-400" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Pinned Notes */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-3 border-b border-orange-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <Pin className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              {t(lang, 'pinnedNotes')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenModule('notes')}
            className="text-xs font-semibold text-orange-600 dark:text-orange-400"
          >
            {t(lang, 'viewAll')}
          </button>
        </div>

        {pinnedNotes.length === 0 ? (
          <div className="px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400">
            No pinned notes.
          </div>
        ) : (
          <div className="divide-y divide-orange-100/80 dark:divide-slate-800">
            {pinnedNotes.map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => onOpenModule('notes')}
                className="w-full px-3.5 py-2.5 text-left hover:bg-orange-50/50 dark:hover:bg-slate-800/50"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {note.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                  {note.content}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Upcoming Calendar Events */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-3 border-b border-orange-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              {t(lang, 'upcomingEvents')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenModule('calendar')}
            className="text-xs font-semibold text-orange-600 dark:text-orange-400"
          >
            {t(lang, 'viewAll')}
          </button>
        </div>

        {upcomingEvents.length === 0 ? (
          <div className="px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400">
            No upcoming reminders.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcomingEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onOpenModule('calendar')}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {ev.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {ev.date} · {ev.time} · {ev.type}
                  </div>
                </div>
                {ev.amount ? (
                  <span className="text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100 shrink-0">
                    {formatINR(ev.amount)}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
