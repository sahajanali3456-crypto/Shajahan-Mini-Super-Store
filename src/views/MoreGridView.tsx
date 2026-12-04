import React from 'react';
import {
  Boxes,
  ShoppingBag,
  Truck,
  Users,
  Store,
  CreditCard,
  Percent,
  BookOpen,
  Wallet,
  RotateCcw,
  BarChart3,
  ShieldCheck,
  StickyNote,
  Calculator,
  CalendarDays,
  FileSpreadsheet,
  Settings,
} from 'lucide-react';
import { Language, PosAppState, SubModule } from '../types';
import { t, TranslationKey } from '../utils/i18n';

interface MoreGridViewProps {
  state: PosAppState;
  lang: Language;
  onOpenModule: (mod: SubModule) => void;
}

export const MoreGridView: React.FC<MoreGridViewProps> = ({ state, lang, onOpenModule }) => {
  const lowStockCount = state.products.filter((p) => p.stock <= p.minStock).length;
  const pendingUpiCount = state.bills.filter(
    (b) => b.onlinePaid > 0 && b.upiVerificationStatus === 'Pending'
  ).length;
  const activeOffersCount = state.offers.filter((o) => o.active).length;

  const items: {
    id: SubModule;
    labelKey: TranslationKey;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    tint: string;
  }[] = [
    {
      id: 'inventory',
      labelKey: 'modInventory',
      subtitle: lowStockCount > 0 ? `${lowStockCount} low stock` : `${state.products.length} items`,
      icon: Boxes,
      tint: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      id: 'purchase',
      labelKey: 'modPurchase',
      subtitle: `${state.purchases.length} ${state.purchases.length === 1 ? 'entry' : 'entries'}`,
      icon: ShoppingBag,
      tint: 'text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40',
    },
    {
      id: 'suppliers',
      labelKey: 'modSuppliers',
      subtitle: `${state.suppliers.length} suppliers`,
      icon: Truck,
      tint: 'text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40',
    },
    {
      id: 'customers',
      labelKey: 'modCustomers',
      subtitle: `${state.customers.length} registered`,
      icon: Users,
      tint: 'text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40',
    },
    {
      id: 'retailers',
      labelKey: 'modRetailers',
      subtitle: `${state.retailers.length} wholesale`,
      icon: Store,
      tint: 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40',
    },
    {
      id: 'payments',
      labelKey: 'modPayments',
      subtitle: pendingUpiCount > 0 ? `${pendingUpiCount} UPI pending` : `${state.bills.length} bills`,
      icon: CreditCard,
      tint: 'text-violet-700 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40',
    },
    {
      id: 'offers',
      labelKey: 'modOffers',
      subtitle: `${activeOffersCount} active`,
      icon: Percent,
      tint: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40',
    },
    {
      id: 'udhaar',
      labelKey: 'modUdhaar',
      subtitle: lang === 'bn' ? 'বাকি হিসাব' : 'Credit ledger',
      icon: BookOpen,
      tint: 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40',
    },
    {
      id: 'cash_expenses',
      labelKey: 'modCashExpenses',
      subtitle: `${state.expenses.length} ${state.expenses.length === 1 ? 'expense' : 'expenses'}`,
      icon: Wallet,
      tint: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      id: 'returns',
      labelKey: 'modReturns',
      subtitle: `${state.returns.length} ${state.returns.length === 1 ? 'return' : 'returns'}`,
      icon: RotateCcw,
      tint: 'text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40',
    },
    {
      id: 'reports',
      labelKey: 'modReports',
      subtitle: lang === 'bn' ? 'বিক্রি ও CSV' : 'Sales & CSV',
      icon: BarChart3,
      tint: 'text-cyan-700 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/40',
    },
    {
      id: 'staff_audit',
      labelKey: 'modStaffAudit',
      subtitle: `${state.auditLogs.length} logs`,
      icon: ShieldCheck,
      tint: 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800',
    },
    {
      id: 'notes',
      labelKey: 'modNotes',
      subtitle: `${state.notes.length} notes`,
      icon: StickyNote,
      tint: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40',
    },
    {
      id: 'calculator',
      labelKey: 'modCalculator',
      subtitle: lang === 'bn' ? 'বেসিক ও দোকান' : 'Basic & Shop',
      icon: Calculator,
      tint: 'text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40',
    },
    {
      id: 'calendar',
      labelKey: 'modCalendar',
      subtitle: `${state.calendarEvents.length} reminders`,
      icon: CalendarDays,
      tint: 'text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40',
    },
    {
      id: 'google_sheets',
      labelKey: 'modGoogleSheets',
      subtitle: lang === 'bn' ? 'শিট সিঙ্ক ও ইমপোর্ট' : 'Sync & Import',
      icon: FileSpreadsheet,
      tint: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      id: 'settings',
      labelKey: 'modSettings',
      subtitle: lang === 'bn' ? 'দোকান ও ব্যাকআপ' : 'Store & Backup',
      icon: Settings,
      tint: 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800',
    },
  ];

  return (
    <div className="px-3.5 py-3.5 space-y-3">
      <div>
        <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
          {lang === 'bn' ? 'দোকানের মডিউলসমূহ' : 'Shop Modules'}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'bn'
            ? 'দোকান পরিচালনার টুল ও গুগল শিটস সিঙ্ক · অফলাইন স্টোর মোড'
            : 'Store management tools & Google Sheets sync · Physical store mode'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenModule(item.id)}
              className="min-h-[84px] rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3 flex items-center gap-3 text-left hover:border-orange-400 active:scale-[0.98] transition"
            >
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${item.tint}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {t(lang, item.labelKey)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {item.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
