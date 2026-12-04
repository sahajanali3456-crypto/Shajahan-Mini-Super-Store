import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  BookOpen,
  Receipt,
  AlertTriangle,
  Search,
  Phone,
  MapPin,
} from 'lucide-react';
import { Customer, PosAppState, Retailer, Supplier } from '../../types';
import { formatINR } from '../../utils/billing';
import { BottomSheet } from '../../components/BottomSheet';

export interface PartiesActions {
  onSaveCustomer: (data: { name: string; mobile: string; address: string }, editId?: string) => void;
  onDeleteCustomer: (id: string) => void;
  onSaveRetailer: (
    data: {
      businessName: string;
      contactName: string;
      mobile: string;
      address: string;
      priceTier: Retailer['priceTier'];
      creditLimit: number;
    },
    editId?: string
  ) => void;
  onDeleteRetailer: (id: string) => void;
  onSaveSupplier: (
    data: { name: string; companyName: string; gstin: string; mobile: string; address: string },
    editId?: string
  ) => void;
  onDeleteSupplier: (id: string) => void;
  onRecordPartyPayment: (params: {
    partyType: 'customer' | 'retailer' | 'supplier';
    partyId: string;
    amount: number;
    mode: 'Cash' | 'UPI' | 'Paytm' | 'Slice';
    reference: string;
    note: string;
  }) => void;
  onStartWholesaleBill: (retailerId: string) => void;
}

interface PartyModuleProps {
  mode: 'customers' | 'retailers' | 'suppliers' | 'udhaar';
  state: PosAppState;
  actions: PartiesActions;
}

export const PartiesModules: React.FC<PartyModuleProps> = ({ mode, state, actions }) => {
  const [query, setQuery] = useState('');
  const [udhaarTab, setUdhaarTab] = useState<'customer' | 'retailer' | 'supplier'>('customer');

  // Add/Edit form states
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [businessOrCompany, setBusinessOrCompany] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [priceTier, setPriceTier] = useState<Retailer['priceTier']>('Standard Wholesale');
  const [creditLimit, setCreditLimit] = useState('15000');
  const [formError, setFormError] = useState('');

  // Delete confirmation sheet state
  const [deleteTarget, setDeleteTarget] = useState<{
    partyType: 'customer' | 'retailer' | 'supplier';
    id: string;
    label: string;
    dueBalance: number;
  } | null>(null);

  // Ledger & Payment sheet state
  const [ledgerTarget, setLedgerTarget] = useState<{
    partyType: 'customer' | 'retailer' | 'supplier';
    id: string;
  } | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'Cash' | 'UPI' | 'Paytm' | 'Slice'>('Cash');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');

  const activePartyType: 'customer' | 'retailer' | 'supplier' =
    mode === 'udhaar'
      ? udhaarTab
      : mode === 'customers'
      ? 'customer'
      : mode === 'retailers'
      ? 'retailer'
      : 'supplier';

  const openAddForm = () => {
    setEditId(null);
    setName('');
    setBusinessOrCompany('');
    setMobile('');
    setAddress('');
    setGstin('');
    setPriceTier('Standard Wholesale');
    setCreditLimit('15000');
    setFormError('');
    setFormOpen(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditId(c.id);
    setName(c.name);
    setMobile(c.mobile);
    setAddress(c.address);
    setFormError('');
    setFormOpen(true);
  };

  const openEditRetailer = (r: Retailer) => {
    setEditId(r.id);
    setBusinessOrCompany(r.businessName);
    setName(r.contactName);
    setMobile(r.mobile);
    setAddress(r.address);
    setPriceTier(r.priceTier);
    setCreditLimit(String(r.creditLimit));
    setFormError('');
    setFormOpen(true);
  };

  const openEditSupplier = (s: Supplier) => {
    setEditId(s.id);
    setName(s.name);
    setBusinessOrCompany(s.companyName);
    setGstin(s.gstin);
    setMobile(s.mobile);
    setAddress(s.address);
    setFormError('');
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (activePartyType === 'customer') {
      if (!name.trim()) {
        setFormError('Customer Name is required.');
        return;
      }
      actions.onSaveCustomer(
        { name: name.trim(), mobile: mobile.trim() || 'Not configured', address: address.trim() || 'Jathigram' },
        editId || undefined
      );
    } else if (activePartyType === 'retailer') {
      if (!businessOrCompany.trim()) {
        setFormError('Business Name is required.');
        return;
      }
      actions.onSaveRetailer(
        {
          businessName: businessOrCompany.trim(),
          contactName: name.trim() || businessOrCompany.trim(),
          mobile: mobile.trim() || 'Not configured',
          address: address.trim() || 'Jathigram',
          priceTier,
          creditLimit: Math.max(0, Number(creditLimit) || 0),
        },
        editId || undefined
      );
    } else {
      if (!name.trim() || !businessOrCompany.trim()) {
        setFormError('Supplier Name and Company Name are required.');
        return;
      }
      actions.onSaveSupplier(
        {
          name: name.trim(),
          companyName: businessOrCompany.trim(),
          gstin: gstin.trim(),
          mobile: mobile.trim() || 'Not configured',
          address: address.trim() || 'West Bengal',
        },
        editId || undefined
      );
    }
    setFormOpen(false);
  };

  const activeLedgerParty = useMemo(() => {
    if (!ledgerTarget) return null;
    if (ledgerTarget.partyType === 'customer') {
      const c = state.customers.find((x) => x.id === ledgerTarget.id);
      return c ? { title: c.name, subtitle: c.mobile, dueBalance: c.dueBalance, ledger: c.ledger } : null;
    }
    if (ledgerTarget.partyType === 'retailer') {
      const r = state.retailers.find((x) => x.id === ledgerTarget.id);
      return r
        ? { title: r.businessName, subtitle: `${r.priceTier} · ${r.mobile}`, dueBalance: r.dueBalance, ledger: r.ledger }
        : null;
    }
    const s = state.suppliers.find((x) => x.id === ledgerTarget.id);
    return s
      ? { title: s.companyName, subtitle: `${s.name} · ${s.mobile}`, dueBalance: s.dueBalance, ledger: s.ledger }
      : null;
  }, [ledgerTarget, state.customers, state.retailers, state.suppliers]);

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerTarget) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a valid payment amount greater than 0.');
      return;
    }
    actions.onRecordPartyPayment({
      partyType: ledgerTarget.partyType,
      partyId: ledgerTarget.id,
      amount: amt,
      mode: payMode,
      reference: payRef.trim(),
      note: payNote.trim() || (ledgerTarget.partyType === 'supplier' ? 'Paid to supplier' : 'Udhaar collected'),
    });
    setPayAmount('');
    setPayRef('');
    setPayNote('');
    setPayError('');
  };

  const q = query.trim().toLowerCase();

  const customersFiltered = state.customers.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.mobile.includes(q) || c.address.toLowerCase().includes(q)
  );
  const retailersFiltered = state.retailers.filter(
    (r) => !q || r.businessName.toLowerCase().includes(q) || r.mobile.includes(q) || r.address.toLowerCase().includes(q)
  );
  const suppliersFiltered = state.suppliers.filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.companyName.toLowerCase().includes(q) || s.mobile.includes(q)
  );

  const totalReceivable =
    state.customers.reduce((s, c) => s + c.dueBalance, 0) +
    state.retailers.reduce((s, r) => s + r.dueBalance, 0);
  const totalPayable = state.suppliers.reduce((s, x) => s + x.dueBalance, 0);

  return (
    <div className="px-3.5 py-3.5 space-y-3.5">
      {mode === 'udhaar' && (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-3">
              <div className="text-[11px] font-medium text-rose-800 dark:text-rose-300">
                To Collect (Udhaar)
              </div>
              <div className="text-lg font-extrabold font-mono-num text-rose-900 dark:text-rose-100 mt-0.5">
                {formatINR(totalReceivable)}
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3">
              <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                To Pay Suppliers
              </div>
              <div className="text-lg font-extrabold font-mono-num text-amber-900 dark:text-amber-100 mt-0.5">
                {formatINR(totalPayable)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800">
            {(
              [
                { id: 'customer', label: 'Customers' },
                { id: 'retailer', label: 'Retailers' },
                { id: 'supplier', label: 'Suppliers' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setUdhaarTab(tab.id)}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                  udhaarTab === tab.id
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'text-orange-900/75 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Search + Add Button */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${activePartyType}s...`}
            aria-label={`Search ${activePartyType}s`}
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        {mode !== 'udhaar' && (
          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[44px] px-3.5 inline-flex items-center gap-1 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold active:scale-95 transition"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        )}
      </div>

      {/* CUSTOMERS LIST */}
      {activePartyType === 'customer' && (
        <div className="space-y-2.5">
          {customersFiltered.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-50">{c.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3" /> {c.mobile}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3" /> {c.address}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Due Balance</div>
                  <div
                    className={`text-sm font-extrabold font-mono-num ${
                      c.dueBalance > 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {formatINR(c.dueBalance)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setLedgerTarget({ partyType: 'customer', id: c.id });
                    setPayAmount(c.dueBalance > 0 ? String(c.dueBalance) : '');
                    setPayError('');
                  }}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-100 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-900 text-xs font-bold"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Ledger & Payment
                </button>
                <button
                  type="button"
                  onClick={() => openEditCustomer(c)}
                  aria-label={`Edit customer ${c.name}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      partyType: 'customer',
                      id: c.id,
                      label: c.name,
                      dueBalance: c.dueBalance,
                    })
                  }
                  aria-label={`Delete customer ${c.name}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* RETAILERS LIST */}
      {activePartyType === 'retailer' && (
        <div className="space-y-2.5">
          {retailersFiltered.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    {r.businessName}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {r.priceTier} · Credit Limit {formatINR(r.creditLimit)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {r.mobile} · {r.address}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Due Balance</div>
                  <div
                    className={`text-sm font-extrabold font-mono-num ${
                      r.dueBalance > 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {formatINR(r.dueBalance)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setLedgerTarget({ partyType: 'retailer', id: r.id });
                    setPayAmount(r.dueBalance > 0 ? String(r.dueBalance) : '');
                    setPayError('');
                  }}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-orange-100 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-900 text-xs font-bold px-2"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Ledger & Payment
                </button>
                <button
                  type="button"
                  onClick={() => actions.onStartWholesaleBill(r.id)}
                  className="min-h-[40px] px-2.5 inline-flex items-center gap-1 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Wholesale Bill
                </button>
                <button
                  type="button"
                  onClick={() => openEditRetailer(r)}
                  aria-label={`Edit retailer ${r.businessName}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      partyType: 'retailer',
                      id: r.id,
                      label: r.businessName,
                      dueBalance: r.dueBalance,
                    })
                  }
                  aria-label={`Delete retailer ${r.businessName}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUPPLIERS LIST */}
      {activePartyType === 'supplier' && (
        <div className="space-y-2.5">
          {suppliersFiltered.map((s) => (
            <div
              key={s.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    {s.companyName}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Contact: {s.name} · GSTIN: {s.gstin || 'Not configured'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {s.mobile} · {s.address}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Payable Due</div>
                  <div
                    className={`text-sm font-extrabold font-mono-num ${
                      s.dueBalance > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {formatINR(s.dueBalance)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setLedgerTarget({ partyType: 'supplier', id: s.id });
                    setPayAmount(s.dueBalance > 0 ? String(s.dueBalance) : '');
                    setPayError('');
                  }}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900 text-xs font-bold"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Ledger & Payment
                </button>
                <button
                  type="button"
                  onClick={() => openEditSupplier(s)}
                  aria-label={`Edit supplier ${s.companyName}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      partyType: 'supplier',
                      id: s.id,
                      label: s.companyName,
                      dueBalance: s.dueBalance,
                    })
                  }
                  aria-label={`Delete supplier ${s.companyName}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ADD / EDIT FORM BOTTOM SHEET */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editId
            ? `Edit ${activePartyType.charAt(0).toUpperCase() + activePartyType.slice(1)}`
            : `Add ${activePartyType.charAt(0).toUpperCase() + activePartyType.slice(1)}`
        }
      >
        <form onSubmit={handleSaveForm} className="space-y-3">
          {formError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              {formError}
            </div>
          )}

          {activePartyType === 'retailer' && (
            <div>
              <label htmlFor="party-biz" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Business / Shop Name *
              </label>
              <input
                id="party-biz"
                type="text"
                required
                value={businessOrCompany}
                onChange={(e) => setBusinessOrCompany(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          {activePartyType === 'supplier' && (
            <div>
              <label htmlFor="party-company" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Company / Agency Name *
              </label>
              <input
                id="party-company"
                type="text"
                required
                value={businessOrCompany}
                onChange={(e) => setBusinessOrCompany(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="party-name" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {activePartyType === 'retailer'
                ? 'Owner / Contact Name'
                : activePartyType === 'supplier'
                ? 'Supplier Contact Name *'
                : 'Customer Name *'}
            </label>
            <input
              id="party-name"
              type="text"
              required={activePartyType !== 'retailer'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label htmlFor="party-mobile" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Mobile Number
            </label>
            <input
              id="party-mobile"
              type="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="10-digit mobile"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
            />
          </div>

          <div>
            <label htmlFor="party-address" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Address
            </label>
            <input
              id="party-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Village / Bazar / Road"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          {activePartyType === 'retailer' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="party-tier" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Wholesale Price Tier
                </label>
                <select
                  id="party-tier"
                  value={priceTier}
                  onChange={(e) => setPriceTier(e.target.value as Retailer['priceTier'])}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="Standard Wholesale">Standard Wholesale</option>
                  <option value="Bulk Tier A">Bulk Tier A</option>
                  <option value="VIP Distributor">VIP Distributor</option>
                </select>
              </div>
              <div>
                <label htmlFor="party-credit" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Credit Limit (₹)
                </label>
                <input
                  id="party-credit"
                  type="number"
                  min={0}
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
                />
              </div>
            </div>
          )}

          {activePartyType === 'supplier' && (
            <div>
              <label htmlFor="party-gstin" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                GSTIN (Optional — leave blank if unregistered)
              </label>
              <input
                id="party-gstin"
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="Not configured"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
              />
            </div>
          )}

          <div className="pt-2 flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold"
            >
              {editId ? 'Save Changes' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[46px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* DELETE CONFIRMATION BOTTOM SHEET WITH OUTSTANDING DUE WARNING */}
      <BottomSheet
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Confirm Deletion"
        subtitle={deleteTarget?.label}
      >
        {deleteTarget && (
          <div className="space-y-4">
            {deleteTarget.dueBalance > 0 ? (
              <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 p-3.5">
                <AlertTriangle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="text-xs text-rose-900 dark:text-rose-100 leading-relaxed">
                  <strong>Warning — Outstanding Due Balance!</strong>{' '}
                  {deleteTarget.label} still has an unsettled balance of{' '}
                  <strong className="font-mono-num">{formatINR(deleteTarget.dueBalance)}</strong>. Deleting
                  this account will remove its Udhaar record and be logged in the Audit Log.
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Delete <strong>{deleteTarget.label}</strong>? Balance is ₹0. This deletion will be recorded in the Audit Log.
              </p>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (deleteTarget.partyType === 'customer') actions.onDeleteCustomer(deleteTarget.id);
                  if (deleteTarget.partyType === 'retailer') actions.onDeleteRetailer(deleteTarget.id);
                  if (deleteTarget.partyType === 'supplier') actions.onDeleteSupplier(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-bold"
              >
                Delete Account
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* LEDGER & PAYMENT COLLECTION BOTTOM SHEET */}
      <BottomSheet
        open={!!activeLedgerParty}
        onClose={() => setLedgerTarget(null)}
        title={activeLedgerParty ? `${activeLedgerParty.title} · Ledger` : 'Ledger'}
        subtitle={activeLedgerParty?.subtitle}
      >
        {activeLedgerParty && ledgerTarget && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Current {ledgerTarget.partyType === 'supplier' ? 'Payable' : 'Due'} Balance
              </span>
              <span
                className={`text-lg font-extrabold font-mono-num ${
                  activeLedgerParty.dueBalance > 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatINR(activeLedgerParty.dueBalance)}
              </span>
            </div>

            {/* Record Payment Form */}
            <form
              onSubmit={handleRecordPayment}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {ledgerTarget.partyType === 'supplier' ? 'Pay Supplier' : 'Collect Udhaar Payment'}
              </div>
              {payError && (
                <div className="text-xs text-rose-700 dark:text-rose-400">{payError}</div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="ledger-amt" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Amount (₹)
                  </label>
                  <input
                    id="ledger-amt"
                    type="number"
                    min={1}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="ledger-mode" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Mode
                  </label>
                  <select
                    id="ledger-mode"
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as 'Cash' | 'UPI' | 'Paytm' | 'Slice')}
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Paytm">Paytm</option>
                    <option value="Slice">Slice</option>
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="UTR / Receipt reference (optional)"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num"
              />
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Note (optional)"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
              >
                Record Payment
              </button>
            </form>

            {/* Ledger History */}
            <div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                Ledger History ({activeLedgerParty.ledger.length})
              </div>
              {activeLedgerParty.ledger.length === 0 ? (
                <div className="text-xs text-slate-500 py-3">No transactions recorded yet.</div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {[...activeLedgerParty.ledger].reverse().map((entry) => (
                    <div key={entry.id} className="px-3 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {entry.note || entry.type}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {new Date(entry.date).toLocaleDateString('en-IN')} · {entry.mode}
                          {entry.reference ? ` · ${entry.reference}` : ''}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-bold font-mono-num shrink-0 ${
                          entry.type === 'payment_in' || entry.type === 'payment_out'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {entry.type === 'payment_in' || entry.type === 'payment_out' ? '-' : '+'}
                        {formatINR(entry.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
