import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Home,
  Receipt,
  Package,
  ScanBarcode,
  LayoutGrid,
  Bell,
  UserCircle2,
  Wifi,
  WifiOff,
  Sun,
  Moon,
  ChevronLeft,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  Bill,
  CalendarEvent,
  CartItem,
  ExpenseRecord,
  Language,
  MainTab,
  NoteItem,
  Offer,
  PosAppState,
  PriceMode,
  Product,
  PurchaseItem,
  Retailer,
  ReturnRecord,
  StaffMember,
  StaffRole,
  StoreSettings,
  SubModule,
  ThemeMode,
} from './types';
import {
  fullFactoryResetDatabase,
  loadPosStateFromDb,
  resetPosDatabase,
  resetTransactionsOnlyInDb,
  savePosStateToDb,
} from './db/indexedDb';
import { createSeedState } from './data/seedData';
import { calculateCartTotals, formatINR, roundCurrency } from './utils/billing';
import { t, TranslationKey } from './utils/i18n';
import { HomeView } from './views/HomeView';
import { BillingCheckoutPayload, BillingView } from './views/BillingView';
import { ProductsView } from './views/ProductsView';
import { ScannerView } from './views/ScannerView';
import { MoreGridView } from './views/MoreGridView';
import { PartiesModules } from './views/modules/PartiesModules';
import { OperationsModules } from './views/modules/OperationsModules';
import { AnalyticsToolsModules } from './views/modules/AnalyticsToolsModules';
import { BottomSheet } from './components/BottomSheet';
import { ReceiptModal } from './components/ReceiptModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { CloudAuthContextProps, CloudSyncCard } from './components/CloudSyncCard';
import { StoreLogo } from './components/StoreLogo';
import { StoreLogoManager } from './components/StoreLogoManager';
import { FactoryResetMode } from './components/FactoryResetSection';
import { GoogleSheetsView } from './views/GoogleSheetsView';
import {
  auth,
  clearWorkspaceAccessToken,
  getWorkspaceAccessToken,
  signInWithGoogle,
  signOutFirebase,
  subscribeWorkspaceToken,
} from './firebase';
import { ParsedSheetProductDraft } from './services/googleSheets';
import {
  CloudSyncStatus,
  createEmptyCloudKnownSets,
  ensureCloudStoreInitialized,
  pushFullStateToCloud,
  subscribeStoreRealtime,
  syncStateDiffToCloud,
} from './services/firestoreSync';

const SUBMODULE_TITLE_KEYS: Record<SubModule, TranslationKey> = {
  inventory: 'modInventory',
  purchase: 'modPurchase',
  suppliers: 'modSuppliers',
  customers: 'modCustomers',
  retailers: 'modRetailers',
  payments: 'modPayments',
  offers: 'modOffers',
  udhaar: 'modUdhaar',
  cash_expenses: 'modCashExpenses',
  returns: 'modReturns',
  reports: 'modReports',
  staff_audit: 'modStaffAudit',
  notes: 'modNotes',
  calculator: 'modCalculator',
  calendar: 'modCalendar',
  google_sheets: 'modGoogleSheets',
  settings: 'modSettings',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [state, setState] = useState<PosAppState>(() => createSeedState());
  const [dbLoaded, setDbLoaded] = useState(false);

  // Navigation state
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [activeSubModule, setActiveSubModule] = useState<SubModule | null>(null);

  // Header preferences
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('shajahan_pos_lang');
    return saved === 'bn' ? 'bn' : 'en';
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('shajahan_pos_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [activeRole, setActiveRole] = useState<StaffRole>('Super Admin');

  // Online/Offline state (supports real browser online/offline + manual test toggle)
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const isOffline = !browserOnline || simulatedOffline;

  // Firebase Auth & Real-time Cloud Sync state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('signed_out');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [fatalCloudError, setFatalCloudError] = useState<Error | null>(null);
  const stateRef = useRef<PosAppState>(state);
  const cloudKnownRef = useRef(createEmptyCloudKnownSets());

  useEffect(() => {
    return subscribeWorkspaceToken((token) => setWorkspaceAccessToken(token));
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Sheets & Modals
  const [notifSheetOpen, setNotifSheetOpen] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Shared POS Cart state (persists across tab switches e.g. Scanner -> Billing)
  const [cart, setCart] = useState<CartItem[]>([]);
  const [priceMode, setPriceMode] = useState<PriceMode>('retail');
  const [selectedPartyType, setSelectedPartyType] = useState<'walkin' | 'customer' | 'retailer'>('walkin');
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [prefillBarcode, setPrefillBarcode] = useState<string | null>(null);
  const [productAddTrigger, setProductAddTrigger] = useState<number>(0);
  const [scannerInit, setScannerInit] = useState<{
    mode: 'scan' | 'generate';
    productId: string | null;
  }>({ mode: 'scan', productId: null });

  const activeStaffMember = useMemo(
    () => state.staff.find((s) => s.role === activeRole) || state.staff[0] || { name: 'Shajahan Ali', role: activeRole },
    [state.staff, activeRole]
  );

  // Load IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    loadPosStateFromDb().then((loaded) => {
      if (mounted) {
        setState(loaded);
        setDbLoaded(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist to IndexedDB whenever state updates after initial load
  useEffect(() => {
    if (!dbLoaded) return;
    savePosStateToDb(state);
  }, [state, dbLoaded]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        cloudKnownRef.current = createEmptyCloudKnownSets();
        setCloudSyncStatus('signed_out');
      }
    });
    return () => unsub();
  }, []);

  // Attach Firestore real-time sync once IndexedDB is loaded and verified Google user is signed in
  useEffect(() => {
    if (!dbLoaded || !authReady) return;
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setCloudSyncStatus('signed_out');
      return;
    }
    if (isOffline) {
      setCloudSyncStatus('offline_queued');
      return;
    }

    let cancelled = false;
    let unsubscribeRealtime: (() => void) | null = null;
    const uid = firebaseUser.uid;
    cloudKnownRef.current = createEmptyCloudKnownSets();
    setCloudSyncStatus('connecting');

    ensureCloudStoreInitialized(uid, stateRef.current, cloudKnownRef.current)
      .then(() => {
        if (cancelled) return;
        unsubscribeRealtime = subscribeStoreRealtime(
          uid,
          cloudKnownRef.current,
          (patch) => {
            if (!cancelled) setState(patch);
          },
          () => {
            if (!cancelled) {
              setCloudSyncStatus('synced');
              setLastSyncedAt(new Date().toISOString());
            }
          },
          (err) => {
            if (!cancelled) {
              setCloudSyncStatus('error');
              setFatalCloudError(err);
            }
          }
        );
        setCloudSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      })
      .catch((err) => {
        if (!cancelled) {
          setCloudSyncStatus('error');
          setFatalCloudError(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => {
      cancelled = true;
      if (unsubscribeRealtime) unsubscribeRealtime();
    };
  }, [dbLoaded, authReady, firebaseUser, isOffline]);

  // Sync theme to <html class="dark">
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('shajahan_pos_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('shajahan_pos_lang', lang);
  }, [lang]);

  // Listen to native online/offline events
  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (fatalCloudError) {
    throw fatalCloudError;
  }

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 2400);
  };

  const syncLocalChangeToCloud = (prevSnap: PosAppState, nextSnap: PosAppState) => {
    if (!firebaseUser?.emailVerified) return;
    if (isOffline) {
      setCloudSyncStatus('offline_queued');
      return;
    }
    setCloudSyncStatus('syncing');
    void syncStateDiffToCloud(firebaseUser.uid, prevSnap, nextSnap, cloudKnownRef.current)
      .then(() => {
        setCloudSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      })
      .catch((err) => {
        setCloudSyncStatus('error');
        setFatalCloudError(err instanceof Error ? err : new Error(String(err)));
      });
  };

  const handleGoogleSignIn = async () => {
    if (isOffline) {
      showToast('Go online to sign in with Google');
      return;
    }
    setAuthBusy(true);
    try {
      const { user, accessToken } = await signInWithGoogle();
      setWorkspaceAccessToken(accessToken);
      showToast(`Signed in as ${user.displayName || user.email || 'Google user'}`);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        showToast('Google sign-in failed. Please try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutFirebase();
      setWorkspaceAccessToken(null);
      showToast('Signed out · Local POS data kept safely');
    } catch {
      showToast('Failed to sign out');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleImportProductsFromSheets = (
    drafts: ParsedSheetProductDraft[],
    sourceLabel: string
  ) => {
    if (drafts.length === 0) return;
    const nowIso = new Date().toISOString();
    let addedCount = 0;
    let updatedCount = 0;

    commitMutation(
      (prev) => {
        const nextProducts = [...prev.products];
        const addedProducts: Product[] = [];
        const byBarcode = new Map<string, number>();
        nextProducts.forEach((p, idx) => byBarcode.set(p.barcode, idx));
        const addedByBarcode = new Map<string, number>();

        for (const draft of drafts) {
          const existingIdx = byBarcode.get(draft.barcode);
          if (existingIdx !== undefined) {
            const existing = nextProducts[existingIdx];
            nextProducts[existingIdx] = {
              ...existing,
              nameEn: draft.nameEn,
              nameBn: draft.nameBn || existing.nameBn,
              purchasePrice: draft.purchasePrice,
              sellingPrice: draft.sellingPrice,
              wholesalePrice: draft.wholesalePrice,
              stock: draft.stock,
              minStock: draft.minStock,
              category: draft.category,
              unit: draft.unit,
              updatedAt: nowIso,
            };
            updatedCount++;
          } else {
            const dupAddedIdx = addedByBarcode.get(draft.barcode);
            if (dupAddedIdx !== undefined) {
              addedProducts[dupAddedIdx] = {
                ...addedProducts[dupAddedIdx],
                ...draft,
                updatedAt: nowIso,
              };
            } else {
              const created: Product = {
                id: makeId('prod'),
                ...draft,
                createdAt: nowIso,
                updatedAt: nowIso,
              };
              addedByBarcode.set(created.barcode, addedProducts.length);
              addedProducts.push(created);
              addedCount++;
            }
          }
        }

        return {
          ...prev,
          products: [...addedProducts, ...nextProducts],
        };
      },
      {
        action: 'IMPORT_PRODUCTS_SHEETS',
        entityType: 'Product',
        details: `Imported ${drafts.length} products from Google Sheet ${sourceLabel}.`,
      }
    );

    showToast(`Imported ${addedCount} new · Updated ${updatedCount} items`);
  };

  // Helper to mutate state + append Audit Log + optional Sync Queue item when offline + Firestore diff sync
  const commitMutation = (
    updater: (prev: PosAppState) => PosAppState,
    audit: { action: string; entityType: string; details: string }
  ) => {
    const nowIso = new Date().toISOString();
    const prevSnap = stateRef.current;
    const updated = updater(prevSnap);
    const newAudit = {
      id: makeId('aud'),
      timestamp: nowIso,
      actorName: activeStaffMember.name,
      actorRole: activeRole,
      action: audit.action,
      entityType: audit.entityType,
      details: audit.details,
    };
    const nextQueue = isOffline
      ? [
          {
            id: makeId('sync'),
            timestamp: nowIso,
            action: audit.action,
            summary: audit.details,
            status: 'pending' as const,
          },
          ...updated.syncQueue,
        ]
      : updated.syncQueue;

    const nextSnap: PosAppState = {
      ...updated,
      auditLogs: [newAudit, ...updated.auditLogs],
      syncQueue: nextQueue,
    };
    stateRef.current = nextSnap;
    setState(nextSnap);
    syncLocalChangeToCloud(prevSnap, nextSnap);
  };

  // -------------------- CHECKOUT HANDLER (ATOMIC) --------------------
  const handleCompleteCheckout = (payload: BillingCheckoutPayload): Bill => {
    const totals = calculateCartTotals(
      payload.items,
      state.offers,
      payload.gstEnabled,
      payload.gstRate
    );
    const nowIso = new Date().toISOString();

    const newBill: Bill = {
      id: makeId('bill'),
      invoiceNumber: payload.invoiceNumber,
      createdAt: nowIso,
      priceMode: payload.priceMode,
      partyType: payload.partyType,
      partyId: payload.partyId,
      partyName: payload.partyName,
      items: payload.items,
      subtotal: totals.subtotal,
      itemDiscountTotal: totals.itemDiscountTotal,
      offerDiscountTotal: totals.offerDiscountTotal,
      appliedOffers: totals.appliedOffers,
      gstEnabled: payload.gstEnabled,
      gstRate: payload.gstRate,
      gstAmount: totals.gstAmount,
      grandTotal: totals.grandTotal,
      estimatedProfit: totals.estimatedProfit,
      paymentMode: payload.paymentMode,
      cashPaid: payload.cashPaid,
      onlinePaid: payload.onlinePaid,
      udhaarAdded: payload.udhaarAdded,
      changeReturned: payload.changeReturned,
      upiProvider: payload.upiProvider,
      utrReference: payload.utrReference,
      upiVerificationStatus: payload.onlinePaid > 0 ? 'Pending' : undefined,
      cashierRole: activeRole,
      cashierName: activeStaffMember.name,
    };

    commitMutation(
      (prev) => {
        // 1. Atomically deduct stock and record stock movements
        const nextMovements = [...prev.stockMovements];
        const nextProducts = prev.products.map((prod) => {
          const sold = payload.items.find((it) => it.productId === prod.id);
          if (!sold) return prod;
          const newStock = Math.max(0, prod.stock - sold.qty);
          nextMovements.unshift({
            id: makeId('mov'),
            date: nowIso,
            productId: prod.id,
            productName: prod.nameEn,
            type: 'sale',
            quantityChange: -sold.qty,
            previousStock: prod.stock,
            newStock,
            reason: `Sale ${payload.invoiceNumber}`,
            actorRole: activeRole,
          });
          return { ...prod, stock: newStock, updatedAt: nowIso };
        });

        // 2. Update Customer or Retailer ledger if Udhaar or registered sale
        const nextCustomers =
          payload.partyType === 'customer' && payload.partyId
            ? prev.customers.map((c) => {
                if (c.id !== payload.partyId) return c;
                return {
                  ...c,
                  dueBalance: roundCurrency(c.dueBalance + payload.udhaarAdded),
                  ledger: [
                    ...c.ledger,
                    {
                      id: makeId('led'),
                      date: nowIso,
                      type: 'sale' as const,
                      amount: payload.udhaarAdded > 0 ? payload.udhaarAdded : totals.grandTotal,
                      mode: payload.paymentMode,
                      reference: payload.invoiceNumber,
                      note:
                        payload.udhaarAdded > 0
                          ? `Bill ${payload.invoiceNumber} on Udhaar`
                          : `Bill ${payload.invoiceNumber} paid (${payload.paymentMode})`,
                    },
                  ],
                };
              })
            : prev.customers;

        const nextRetailers =
          payload.partyType === 'retailer' && payload.partyId
            ? prev.retailers.map((r) => {
                if (r.id !== payload.partyId) return r;
                return {
                  ...r,
                  dueBalance: roundCurrency(r.dueBalance + payload.udhaarAdded),
                  ledger: [
                    ...r.ledger,
                    {
                      id: makeId('led'),
                      date: nowIso,
                      type: 'sale' as const,
                      amount: payload.udhaarAdded > 0 ? payload.udhaarAdded : totals.grandTotal,
                      mode: payload.paymentMode,
                      reference: payload.invoiceNumber,
                      note:
                        payload.udhaarAdded > 0
                          ? `Wholesale Bill ${payload.invoiceNumber} on Udhaar`
                          : `Wholesale Bill ${payload.invoiceNumber} paid`,
                    },
                  ],
                };
              })
            : prev.retailers;

        // 3. Update Cash Register
        const nextRegister = {
          ...prev.cashRegister,
          cashSalesToday: roundCurrency(prev.cashRegister.cashSalesToday + payload.cashPaid),
        };

        return {
          ...prev,
          products: nextProducts,
          stockMovements: nextMovements,
          bills: [newBill, ...prev.bills],
          customers: nextCustomers,
          retailers: nextRetailers,
          cashRegister: nextRegister,
          nextInvoiceSeq: prev.nextInvoiceSeq + 1,
        };
      },
      {
        action: 'CREATE_BILL',
        entityType: 'Bill',
        details: `Saved ${payload.invoiceNumber} for ${formatINR(totals.grandTotal)} via ${payload.paymentMode} (${payload.partyName}).`,
      }
    );

    setCart([]);
    setSelectedPartyType('walkin');
    setSelectedPartyId('');
    setPriceMode('retail');
    setReceiptBill(newBill);
    showToast(`Bill ${payload.invoiceNumber} saved`);
    return newBill;
  };

  // -------------------- PRODUCT HANDLERS --------------------
  const handleSaveProduct = (
    data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
    editId?: string
  ) => {
    const nowIso = new Date().toISOString();
    commitMutation(
      (prev) => {
        if (editId) {
          return {
            ...prev,
            products: prev.products.map((p) =>
              p.id === editId ? { ...p, ...data, updatedAt: nowIso } : p
            ),
          };
        }
        const created: Product = {
          ...data,
          id: makeId('prod'),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...prev,
          products: [created, ...prev.products],
        };
      },
      {
        action: editId ? 'EDIT_PRODUCT' : 'ADD_PRODUCT',
        entityType: 'Product',
        details: `${editId ? 'Updated' : 'Added'} product "${data.nameEn}" (Barcode: ${data.barcode}, Stock: ${data.stock}).`,
      }
    );
    showToast(editId ? 'Product updated' : 'Product added');
  };

  const handleDeleteProduct = (productId: string) => {
    const target = state.products.find((p) => p.id === productId);
    if (!target) return;
    commitMutation(
      (prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
      }),
      {
        action: 'DELETE_PRODUCT',
        entityType: 'Product',
        details: `Deleted product "${target.nameEn}" (Barcode: ${target.barcode}).`,
      }
    );
    showToast('Product deleted');
  };

  // -------------------- SCANNER -> BILLING HANDLER --------------------
  const handleAddScannedProductToBill = (product: Product, qty: number) => {
    const unitPrice = priceMode === 'wholesale' ? product.wholesalePrice : product.sellingPrice;
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        return prev.map((c) =>
          c.productId === product.id
            ? { ...c, qty: Math.min(product.stock, c.qty + qty), unitPrice }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          nameEn: product.nameEn,
          nameBn: product.nameBn,
          barcode: product.barcode,
          unit: product.unit,
          qty: Math.min(product.stock, qty),
          unitPrice,
          purchasePrice: product.purchasePrice,
          itemDiscount: 0,
        },
      ];
    });
    showToast(`Added ${qty} × ${product.nameEn} to Bill`);
  };

  // -------------------- PARTIES ACTIONS --------------------
  const partiesActions = {
    onSaveCustomer: (data: { name: string; mobile: string; address: string }, editId?: string) => {
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          customers: editId
            ? prev.customers.map((c) => (c.id === editId ? { ...c, ...data } : c))
            : [
                {
                  id: makeId('cust'),
                  ...data,
                  dueBalance: 0,
                  ledger: [],
                  createdAt: nowIso,
                },
                ...prev.customers,
              ],
        }),
        {
          action: editId ? 'EDIT_CUSTOMER' : 'ADD_CUSTOMER',
          entityType: 'Customer',
          details: `${editId ? 'Updated' : 'Added'} customer "${data.name}".`,
        }
      );
      showToast(editId ? 'Customer updated' : 'Customer added');
    },
    onDeleteCustomer: (id: string) => {
      const target = state.customers.find((c) => c.id === id);
      if (!target) return;
      commitMutation(
        (prev) => ({ ...prev, customers: prev.customers.filter((c) => c.id !== id) }),
        {
          action: 'DELETE_CUSTOMER',
          entityType: 'Customer',
          details: `Deleted customer "${target.name}" (Outstanding due at deletion: ${formatINR(target.dueBalance)}).`,
        }
      );
      showToast('Customer deleted');
    },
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
    ) => {
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          retailers: editId
            ? prev.retailers.map((r) => (r.id === editId ? { ...r, ...data } : r))
            : [
                {
                  id: makeId('ret'),
                  ...data,
                  dueBalance: 0,
                  ledger: [],
                  createdAt: nowIso,
                },
                ...prev.retailers,
              ],
        }),
        {
          action: editId ? 'EDIT_RETAILER' : 'ADD_RETAILER',
          entityType: 'Retailer',
          details: `${editId ? 'Updated' : 'Added'} retailer "${data.businessName}".`,
        }
      );
      showToast(editId ? 'Retailer updated' : 'Retailer added');
    },
    onDeleteRetailer: (id: string) => {
      const target = state.retailers.find((r) => r.id === id);
      if (!target) return;
      commitMutation(
        (prev) => ({ ...prev, retailers: prev.retailers.filter((r) => r.id !== id) }),
        {
          action: 'DELETE_RETAILER',
          entityType: 'Retailer',
          details: `Deleted retailer "${target.businessName}" (Outstanding due: ${formatINR(target.dueBalance)}).`,
        }
      );
      showToast('Retailer deleted');
    },
    onSaveSupplier: (
      data: { name: string; companyName: string; gstin: string; mobile: string; address: string },
      editId?: string
    ) => {
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          suppliers: editId
            ? prev.suppliers.map((s) => (s.id === editId ? { ...s, ...data } : s))
            : [
                {
                  id: makeId('sup'),
                  ...data,
                  dueBalance: 0,
                  ledger: [],
                  createdAt: nowIso,
                },
                ...prev.suppliers,
              ],
        }),
        {
          action: editId ? 'EDIT_SUPPLIER' : 'ADD_SUPPLIER',
          entityType: 'Supplier',
          details: `${editId ? 'Updated' : 'Added'} supplier "${data.companyName}".`,
        }
      );
      showToast(editId ? 'Supplier updated' : 'Supplier added');
    },
    onDeleteSupplier: (id: string) => {
      const target = state.suppliers.find((s) => s.id === id);
      if (!target) return;
      commitMutation(
        (prev) => ({ ...prev, suppliers: prev.suppliers.filter((s) => s.id !== id) }),
        {
          action: 'DELETE_SUPPLIER',
          entityType: 'Supplier',
          details: `Deleted supplier "${target.companyName}" (Payable due: ${formatINR(target.dueBalance)}).`,
        }
      );
      showToast('Supplier deleted');
    },
    onRecordPartyPayment: (params: {
      partyType: 'customer' | 'retailer' | 'supplier';
      partyId: string;
      amount: number;
      mode: 'Cash' | 'UPI' | 'Paytm' | 'Slice';
      reference: string;
      note: string;
    }) => {
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => {
          const entry = {
            id: makeId('led'),
            date: nowIso,
            type: params.partyType === 'supplier' ? ('payment_out' as const) : ('payment_in' as const),
            amount: params.amount,
            mode: params.mode,
            reference: params.reference,
            note: params.note,
          };

          const nextRegister = { ...prev.cashRegister };
          if (params.mode === 'Cash') {
            if (params.partyType === 'supplier') {
              nextRegister.cashPurchasesToday = roundCurrency(nextRegister.cashPurchasesToday + params.amount);
            } else {
              nextRegister.cashUdhaarCollected = roundCurrency(nextRegister.cashUdhaarCollected + params.amount);
            }
          }

          return {
            ...prev,
            cashRegister: nextRegister,
            customers:
              params.partyType === 'customer'
                ? prev.customers.map((c) =>
                    c.id === params.partyId
                      ? {
                          ...c,
                          dueBalance: Math.max(0, roundCurrency(c.dueBalance - params.amount)),
                          ledger: [...c.ledger, entry],
                        }
                      : c
                  )
                : prev.customers,
            retailers:
              params.partyType === 'retailer'
                ? prev.retailers.map((r) =>
                    r.id === params.partyId
                      ? {
                          ...r,
                          dueBalance: Math.max(0, roundCurrency(r.dueBalance - params.amount)),
                          ledger: [...r.ledger, entry],
                        }
                      : r
                  )
                : prev.retailers,
            suppliers:
              params.partyType === 'supplier'
                ? prev.suppliers.map((s) =>
                    s.id === params.partyId
                      ? {
                          ...s,
                          dueBalance: Math.max(0, roundCurrency(s.dueBalance - params.amount)),
                          ledger: [...s.ledger, entry],
                        }
                      : s
                  )
                : prev.suppliers,
          };
        },
        {
          action: 'RECORD_LEDGER_PAYMENT',
          entityType: params.partyType,
          details: `Recorded ${formatINR(params.amount)} (${params.mode}) for ${params.partyType} ${params.partyId}.`,
        }
      );
      showToast('Ledger payment recorded');
    },
    onStartWholesaleBill: (retailerId: string) => {
      setSelectedPartyType('retailer');
      setSelectedPartyId(retailerId);
      setPriceMode('wholesale');
      setActiveSubModule(null);
      setActiveTab('billing');
      showToast('Switched to Wholesale Billing');
    },
  };

  // -------------------- OPERATIONS ACTIONS --------------------
  const operationsActions = {
    onAdjustStock: (params: {
      productId: string;
      type: 'stock_in' | 'stock_out' | 'damaged';
      qty: number;
      reason: string;
    }) => {
      const nowIso = new Date().toISOString();
      const target = state.products.find((p) => p.id === params.productId);
      if (!target) return;
      const delta = params.type === 'stock_in' ? params.qty : -params.qty;
      const newStock = Math.max(0, target.stock + delta);
      commitMutation(
        (prev) => ({
          ...prev,
          products: prev.products.map((p) =>
            p.id === params.productId ? { ...p, stock: newStock, updatedAt: nowIso } : p
          ),
          stockMovements: [
            {
              id: makeId('mov'),
              date: nowIso,
              productId: target.id,
              productName: target.nameEn,
              type: params.type,
              quantityChange: delta,
              previousStock: target.stock,
              newStock,
              reason: params.reason,
              actorRole: activeRole,
            },
            ...prev.stockMovements,
          ],
        }),
        {
          action: 'STOCK_ADJUSTMENT',
          entityType: 'Inventory',
          details: `${params.type} ${delta} on "${target.nameEn}" (${target.stock} -> ${newStock}): ${params.reason}`,
        }
      );
      showToast('Stock updated');
    },
    onCreatePurchase: (params: {
      supplierId: string;
      items: PurchaseItem[];
      paidAmount: number;
      paymentMode: 'Cash' | 'UPI' | 'Credit';
      notes: string;
    }) => {
      const nowIso = new Date().toISOString();
      const supplier = state.suppliers.find((s) => s.id === params.supplierId);
      if (!supplier) return;
      const totalAmount = roundCurrency(params.items.reduce((s, i) => s + i.lineTotal, 0));
      const dueAmount = Math.max(0, roundCurrency(totalAmount - params.paidAmount));
      const purchaseNo = `PUR-${state.nextPurchaseSeq}`;

      commitMutation(
        (prev) => {
          const nextMovements = [...prev.stockMovements];
          const nextProducts = prev.products.map((p) => {
            const bought = params.items.find((it) => it.productId === p.id);
            if (!bought) return p;
            const newStock = p.stock + bought.qty;
            nextMovements.unshift({
              id: makeId('mov'),
              date: nowIso,
              productId: p.id,
              productName: p.nameEn,
              type: 'purchase',
              quantityChange: bought.qty,
              previousStock: p.stock,
              newStock,
              reason: `Purchase ${purchaseNo}`,
              actorRole: activeRole,
            });
            return { ...p, stock: newStock, purchasePrice: bought.purchaseRate, updatedAt: nowIso };
          });

          const nextSuppliers = prev.suppliers.map((s) =>
            s.id === supplier.id
              ? {
                  ...s,
                  dueBalance: roundCurrency(s.dueBalance + dueAmount),
                  ledger: [
                    ...s.ledger,
                    {
                      id: makeId('led'),
                      date: nowIso,
                      type: 'purchase' as const,
                      amount: dueAmount > 0 ? dueAmount : totalAmount,
                      mode: params.paymentMode,
                      reference: purchaseNo,
                      note: params.notes,
                    },
                  ],
                }
              : s
          );

          const nextRegister =
            params.paymentMode === 'Cash'
              ? {
                  ...prev.cashRegister,
                  cashPurchasesToday: roundCurrency(prev.cashRegister.cashPurchasesToday + params.paidAmount),
                }
              : prev.cashRegister;

          return {
            ...prev,
            products: nextProducts,
            stockMovements: nextMovements,
            suppliers: nextSuppliers,
            cashRegister: nextRegister,
            purchases: [
              {
                id: makeId('pur'),
                purchaseNo,
                date: nowIso,
                supplierId: supplier.id,
                supplierName: supplier.companyName,
                items: params.items,
                totalAmount,
                paidAmount: params.paidAmount,
                dueAmount,
                paymentMode: params.paymentMode,
                notes: params.notes,
              },
              ...prev.purchases,
            ],
            nextPurchaseSeq: prev.nextPurchaseSeq + 1,
          };
        },
        {
          action: 'CREATE_PURCHASE',
          entityType: 'Purchase',
          details: `Recorded ${purchaseNo} from ${supplier.companyName} for ${formatINR(totalAmount)}.`,
        }
      );
      showToast(`Purchase ${purchaseNo} saved`);
    },
    onUpdateUpiVerification: (billId: string, status: 'Verified' | 'Flagged' | 'Pending', utr?: string) => {
      commitMutation(
        (prev) => ({
          ...prev,
          bills: prev.bills.map((b) =>
            b.id === billId
              ? { ...b, upiVerificationStatus: status, utrReference: utr !== undefined ? utr : b.utrReference }
              : b
          ),
        }),
        {
          action: 'UPI_VERIFICATION',
          entityType: 'Payment',
          details: `Marked bill ${billId} UPI status as ${status}.`,
        }
      );
      showToast(`Payment marked ${status}`);
    },
    onViewReceipt: (bill: Bill) => setReceiptBill(bill),
    onSaveOffer: (offer: Omit<Offer, 'id'>) => {
      commitMutation(
        (prev) => ({ ...prev, offers: [{ ...offer, id: makeId('off') }, ...prev.offers] }),
        { action: 'CREATE_OFFER', entityType: 'Offer', details: `Created offer "${offer.title}".` }
      );
      showToast('Offer created');
    },
    onToggleOffer: (offerId: string) => {
      commitMutation(
        (prev) => ({
          ...prev,
          offers: prev.offers.map((o) => (o.id === offerId ? { ...o, active: !o.active } : o)),
        }),
        { action: 'TOGGLE_OFFER', entityType: 'Offer', details: `Toggled offer ${offerId}.` }
      );
    },
    onDeleteOffer: (offerId: string) => {
      commitMutation(
        (prev) => ({ ...prev, offers: prev.offers.filter((o) => o.id !== offerId) }),
        { action: 'DELETE_OFFER', entityType: 'Offer', details: `Deleted offer ${offerId}.` }
      );
      showToast('Offer deleted');
    },
    onUpdateCashRegister: (openingCash: number, closingCounted?: number) => {
      commitMutation(
        (prev) => ({
          ...prev,
          cashRegister: {
            ...prev.cashRegister,
            openingCash,
            closingCountedCash: closingCounted,
            closedAt: closingCounted !== undefined ? new Date().toISOString() : undefined,
          },
        }),
        {
          action: 'UPDATE_CASH_REGISTER',
          entityType: 'CashRegister',
          details: `Updated opening cash to ${formatINR(openingCash)}${
            closingCounted !== undefined ? `, closing count ${formatINR(closingCounted)}` : ''
          }.`,
        }
      );
      showToast('Cash register updated');
    },
    onAddExpense: (exp: Omit<ExpenseRecord, 'id' | 'date'>) => {
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          expenses: [{ ...exp, id: makeId('exp'), date: nowIso }, ...prev.expenses],
          cashRegister:
            exp.paymentMode === 'Cash'
              ? {
                  ...prev.cashRegister,
                  cashExpensesToday: roundCurrency(prev.cashRegister.cashExpensesToday + exp.amount),
                }
              : prev.cashRegister,
        }),
        {
          action: 'ADD_EXPENSE',
          entityType: 'Expense',
          details: `Added expense "${exp.title}" (${exp.category}) for ${formatINR(exp.amount)}.`,
        }
      );
      showToast('Expense added');
    },
    onDeleteExpense: (expenseId: string) => {
      const target = state.expenses.find((e) => e.id === expenseId);
      if (!target) return;
      commitMutation(
        (prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== expenseId),
          cashRegister:
            target.paymentMode === 'Cash'
              ? {
                  ...prev.cashRegister,
                  cashExpensesToday: Math.max(0, roundCurrency(prev.cashRegister.cashExpensesToday - target.amount)),
                }
              : prev.cashRegister,
        }),
        {
          action: 'DELETE_EXPENSE',
          entityType: 'Expense',
          details: `Deleted expense "${target.title}" (${formatINR(target.amount)}).`,
        }
      );
      showToast('Expense deleted');
    },
    onProcessReturn: (ret: Omit<ReturnRecord, 'id' | 'date'>) => {
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => {
          const nextMovements = [...prev.stockMovements];
          const nextProducts = prev.products.map((p) => {
            const retItem = ret.items.find((it) => it.productId === p.id);
            if (!retItem) return p;
            const restockQty = retItem.condition === 'good' ? retItem.qty : 0;
            const newStock = p.stock + restockQty;
            nextMovements.unshift({
              id: makeId('mov'),
              date: nowIso,
              productId: p.id,
              productName: p.nameEn,
              type: retItem.condition === 'good' ? 'return_good' : 'return_damaged',
              quantityChange: restockQty,
              previousStock: p.stock,
              newStock,
              reason: `Return ${ret.invoiceNumber} (${retItem.condition})`,
              actorRole: activeRole,
            });
            return { ...p, stock: newStock, updatedAt: nowIso };
          });

          const nextRegister =
            ret.refundMode === 'Cash'
              ? {
                  ...prev.cashRegister,
                  cashRefundsToday: roundCurrency(prev.cashRegister.cashRefundsToday + ret.totalRefund),
                }
              : prev.cashRegister;

          return {
            ...prev,
            products: nextProducts,
            stockMovements: nextMovements,
            cashRegister: nextRegister,
            returns: [{ ...ret, id: makeId('ret'), date: nowIso }, ...prev.returns],
          };
        },
        {
          action: 'PROCESS_RETURN',
          entityType: 'Return',
          details: `Processed return for ${ret.invoiceNumber} refunding ${formatINR(ret.totalRefund)} (${ret.refundMode}).`,
        }
      );
      showToast('Return processed');
    },
  };

  // -------------------- ANALYTICS & TOOLS ACTIONS --------------------
  const analyticsToolsActions = {
    onAddStaff: (member: Omit<StaffMember, 'id'>) => {
      commitMutation(
        (prev) => ({ ...prev, staff: [...prev.staff, { ...member, id: makeId('st') }] }),
        { action: 'ADD_STAFF', entityType: 'Staff', details: `Added staff "${member.name}" as ${member.role}.` }
      );
      showToast('Staff added');
    },
    onToggleStaff: (id: string) => {
      commitMutation(
        (prev) => ({
          ...prev,
          staff: prev.staff.map((s) => (s.id === id ? { ...s, active: !s.active } : s)),
        }),
        { action: 'TOGGLE_STAFF', entityType: 'Staff', details: `Updated staff active status (${id}).` }
      );
    },
    onSaveNote: (note: Omit<NoteItem, 'id' | 'createdAt' | 'updatedAt'>, editId?: string) => {
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          notes: editId
            ? prev.notes.map((n) => (n.id === editId ? { ...n, ...note, updatedAt: nowIso } : n))
            : [{ ...note, id: makeId('note'), createdAt: nowIso, updatedAt: nowIso }, ...prev.notes],
        }),
        { action: 'SAVE_NOTE', entityType: 'Note', details: `Saved note "${note.title}".` }
      );
      showToast('Note saved');
    },
    onToggleNotePin: (id: string) => {
      const prevSnap = stateRef.current;
      const nextSnap: PosAppState = {
        ...prevSnap,
        notes: prevSnap.notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
      };
      stateRef.current = nextSnap;
      setState(nextSnap);
      syncLocalChangeToCloud(prevSnap, nextSnap);
    },
    onToggleNoteComplete: (id: string) => {
      const prevSnap = stateRef.current;
      const nextSnap: PosAppState = {
        ...prevSnap,
        notes: prevSnap.notes.map((n) => (n.id === id ? { ...n, completed: !n.completed } : n)),
      };
      stateRef.current = nextSnap;
      setState(nextSnap);
      syncLocalChangeToCloud(prevSnap, nextSnap);
    },
    onDeleteNote: (id: string) => {
      commitMutation(
        (prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }),
        { action: 'DELETE_NOTE', entityType: 'Note', details: `Deleted note ${id}.` }
      );
    },
    onAddCalendarEvent: (ev: Omit<CalendarEvent, 'id'>) => {
      commitMutation(
        (prev) => ({ ...prev, calendarEvents: [{ ...ev, id: makeId('ev') }, ...prev.calendarEvents] }),
        { action: 'ADD_CALENDAR_EVENT', entityType: 'Calendar', details: `Scheduled "${ev.title}" on ${ev.date}.` }
      );
      showToast('Reminder added');
    },
    onToggleCalendarEvent: (id: string) => {
      const prevSnap = stateRef.current;
      const nextSnap: PosAppState = {
        ...prevSnap,
        calendarEvents: prevSnap.calendarEvents.map((e) =>
          e.id === id ? { ...e, completed: !e.completed } : e
        ),
      };
      stateRef.current = nextSnap;
      setState(nextSnap);
      syncLocalChangeToCloud(prevSnap, nextSnap);
    },
    onDeleteCalendarEvent: (id: string) => {
      commitMutation(
        (prev) => ({ ...prev, calendarEvents: prev.calendarEvents.filter((e) => e.id !== id) }),
        { action: 'DELETE_CALENDAR_EVENT', entityType: 'Calendar', details: `Deleted calendar reminder ${id}.` }
      );
    },
    onUpdateSettings: (settings: StoreSettings) => {
      commitMutation(
        (prev) => ({ ...prev, settings }),
        { action: 'UPDATE_SETTINGS', entityType: 'Settings', details: 'Updated store profile and printer settings.' }
      );
      showToast('Settings saved');
    },
    onSaveStoreLogo: (dataUrl: string, source: 'upload' | 'camera') => {
      commitMutation(
        (prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            logo: dataUrl,
          },
        }),
        {
          action: 'UPDATE_STORE_LOGO',
          entityType: 'Settings',
          details: `Updated custom store logo via ${source === 'camera' ? 'camera capture' : 'image upload'}.`,
        }
      );
      showToast('Store logo updated');
    },
    onResetStoreLogo: () => {
      commitMutation(
        (prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            logo: undefined,
          },
        }),
        {
          action: 'RESET_STORE_LOGO',
          entityType: 'Settings',
          details: 'Reset store logo back to default store icon.',
        }
      );
      showToast('Store logo reset to default');
    },
    onSyncNow: async () => {
      if (isOffline) {
        showToast('Currently offline · Connect to sync');
        return;
      }
      if (firebaseUser?.emailVerified) {
        setCloudSyncStatus('syncing');
        try {
          await pushFullStateToCloud(firebaseUser.uid, stateRef.current, cloudKnownRef.current);
          setState((prev) => ({
            ...prev,
            syncQueue: prev.syncQueue.map((item) => ({ ...item, status: 'synced' as const })),
          }));
          setCloudSyncStatus('synced');
          setLastSyncedAt(new Date().toISOString());
          showToast('Synced with Firebase Cloud Firestore');
        } catch (err) {
          setCloudSyncStatus('error');
          setFatalCloudError(err instanceof Error ? err : new Error(String(err)));
        }
      } else {
        setState((prev) => ({
          ...prev,
          syncQueue: prev.syncQueue.map((item) => ({ ...item, status: 'synced' as const })),
        }));
        showToast('Local queue cleared · Sign in with Google for cloud backup');
      }
    },
    onRestoreBackup: (json: PosAppState) => {
      const normalizedJson: PosAppState = {
        ...json,
        settings: {
          ...createSeedState().settings,
          ...(json.settings || {}),
        },
      };
      stateRef.current = normalizedJson;
      setState(normalizedJson);
      savePosStateToDb(normalizedJson);
      if (firebaseUser?.emailVerified && !isOffline) {
        setCloudSyncStatus('syncing');
        void pushFullStateToCloud(firebaseUser.uid, normalizedJson, cloudKnownRef.current)
          .then(() => {
            setCloudSyncStatus('synced');
            setLastSyncedAt(new Date().toISOString());
          })
          .catch((err) => {
            setCloudSyncStatus('error');
            setFatalCloudError(err instanceof Error ? err : new Error(String(err)));
          });
      }
      showToast('Backup restored');
    },
    onResetSampleData: async () => {
      const fresh = await resetPosDatabase();
      stateRef.current = fresh;
      setState(fresh);
      setCart([]);
      showToast('Sample data restored');
    },
    onFactoryReset: async (mode: FactoryResetMode) => {
      if (activeRole !== 'Super Admin') {
        showToast('Owner / Super Admin access required');
        return;
      }

      // Disconnect Firebase Cloud Sync cleanly so immutable cloud history cannot overwrite reset
      if (firebaseUser) {
        try {
          await signOutFirebase();
        } catch {
          // ignore offline sign-out errors
        }
        clearWorkspaceAccessToken();
        setWorkspaceAccessToken(null);
        cloudKnownRef.current = createEmptyCloudKnownSets();
        setCloudSyncStatus('signed_out');
        setLastSyncedAt(null);
      }

      if (mode === 'transactions') {
        const nextState = await resetTransactionsOnlyInDb(
          stateRef.current,
          activeStaffMember.name
        );
        stateRef.current = nextState;
        setState(nextState);
        setCart([]);
        setPriceMode('retail');
        setSelectedPartyType('walkin');
        setSelectedPartyId('');
        setPrefillBarcode(null);
        setScannerInit({ mode: 'scan', productId: null });
        setReceiptBill(null);
        setNotifSheetOpen(false);
        setProfileSheetOpen(false);
        setActiveSubModule(null);
        setActiveTab('home');
        showToast(
          lang === 'bn'
            ? 'ফ্যাক্টরি রিসেট সম্পন্ন · লেনদেন মুছে ফেলা হয়েছে'
            : 'Factory Reset Complete · Transactions cleared'
        );
      } else {
        const freshClean = await fullFactoryResetDatabase();
        stateRef.current = freshClean;
        setState(freshClean);
        setCart([]);
        setPriceMode('retail');
        setSelectedPartyType('walkin');
        setSelectedPartyId('');
        setPrefillBarcode(null);
        setScannerInit({ mode: 'scan', productId: null });
        setReceiptBill(null);
        setNotifSheetOpen(false);
        setProfileSheetOpen(false);
        setSimulatedOffline(false);
        setTheme('light');
        setLang('en');
        setActiveRole('Super Admin');
        setActiveSubModule(null);
        setActiveTab('home');
        showToast('Factory Reset Complete · Fresh clean store ready');
      }
    },
  };

  // Notifications count (low stock + pending manual UPI checks)
  const lowStockProducts = state.products.filter((p) => p.stock <= p.minStock);
  const pendingUpiBills = state.bills.filter(
    (b) => b.onlinePaid > 0 && b.upiVerificationStatus === 'Pending'
  );
  const alertCount = lowStockProducts.length + pendingUpiBills.length;
  const pendingSyncCount = state.syncQueue.filter((q) => q.status === 'pending').length;

  const openModule = (mod: SubModule) => {
    setActiveTab('more');
    setActiveSubModule(mod);
  };

  const cloudProps: CloudAuthContextProps = {
    user: firebaseUser,
    authReady,
    syncStatus: cloudSyncStatus,
    lastSyncedAt,
    pendingCount: pendingSyncCount,
    isOffline,
    authBusy,
    hasSheetsToken: Boolean(workspaceAccessToken),
    accessToken: workspaceAccessToken,
    storeLogo: state.settings.logo,
    storeName: state.settings.storeName,
    onSignIn: handleGoogleSignIn,
    onSignOut: handleGoogleSignOut,
    onAuthExpired: () => {
      clearWorkspaceAccessToken();
      setWorkspaceAccessToken(null);
    },
    onSyncNow: () => {
      void analyticsToolsActions.onSyncNow();
    },
    onOpenGoogleSheets: () => {
      setProfileSheetOpen(false);
      openModule('google_sheets');
    },
  };

  const selectMainTab = (tab: MainTab) => {
    setActiveTab(tab);
    setActiveSubModule(null);
  };

  if (!dbLoaded) {
    return (
      <div className="min-h-dvh w-full flex justify-center bg-orange-100/70 dark:bg-zinc-950">
        <div className="w-full max-w-[430px] min-h-dvh flex flex-col items-center justify-center gap-4 px-6 bg-[#FFF7ED] dark:bg-slate-950 border-x border-orange-200/70 dark:border-slate-800">
          <StoreLogo
            logo={state.settings.logo}
            storeName={state.settings.storeName}
            size="xl"
            rounded="2xl"
          />
          <div className="text-center space-y-1">
            <h1 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              {state.settings.storeName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {state.settings.location}
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl bg-orange-100 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-900/70 px-3.5 py-2 text-xs font-bold text-orange-700 dark:text-orange-300">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>Loading offline POS ledger...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh w-full flex justify-center bg-orange-100/70 dark:bg-zinc-950">
      {/* Strictly Mobile-Only Android Portrait Shell (max-width 430px centered) */}
      <div className="relative w-full max-w-[430px] min-h-dvh flex flex-col bg-[#FFF7ED] dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xl border-x border-orange-200/70 dark:border-slate-800/80 overflow-x-hidden">
        {/* FIXED MOBILE HEADER (compact 56px) */}
        <header className="sticky top-0 z-40 h-[56px] px-2.5 flex items-center justify-between gap-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-orange-200/70 dark:border-slate-800 no-print">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {activeSubModule ? (
              <button
                type="button"
                onClick={() => setActiveSubModule(null)}
                aria-label="Back to More modules"
                className="min-h-[40px] min-w-[38px] -ml-1 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-800 shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : (
              <StoreLogo
                logo={state.settings.logo}
                storeName={state.settings.storeName}
                size="sm"
                rounded="xl"
              />
            )}

            <div className="min-w-0 flex-1">
              <h1 className="text-[11px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.15] line-clamp-2">
                {activeSubModule
                  ? t(lang, SUBMODULE_TITLE_KEYS[activeSubModule])
                  : lang === 'bn'
                  ? t('bn', 'storeName')
                  : state.settings.storeName}
              </h1>
              {activeSubModule && (
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                  {state.settings.storeName}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Clickable Online/Offline Status Toggle with pending sync count */}
            <button
              type="button"
              onClick={() => {
                const nextSim = !simulatedOffline;
                setSimulatedOffline(nextSim);
                showToast(nextSim ? 'Offline test mode enabled' : 'Back online');
              }}
              aria-label={`Connectivity status: ${isOffline ? 'Offline' : 'Online'}. Tap to toggle test mode`}
              className={`min-h-[34px] px-1.5 inline-flex items-center gap-1 rounded-lg border text-[10px] font-bold transition whitespace-nowrap ${
                isOffline
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                  : 'bg-orange-100 dark:bg-orange-950/50 border-orange-200 dark:border-orange-900/70 text-orange-700 dark:text-orange-300'
              }`}
            >
              {isOffline ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
              <span>{isOffline ? t(lang, 'offline') : t(lang, 'online')}</span>
              {pendingSyncCount > 0 && (
                <span className="font-mono-num">({pendingSyncCount})</span>
              )}
            </button>

            {/* Instant EN/BN Toggle */}
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'bn' : 'en'))}
              aria-label="Toggle English or Bengali language"
              className="min-h-[34px] px-1.5 rounded-lg border border-orange-200/80 dark:border-slate-700 bg-orange-50/70 dark:bg-slate-800 text-[10px] font-bold text-orange-800 dark:text-orange-200 whitespace-nowrap"
            >
              {lang === 'en' ? 'বাংলা' : 'EN'}
            </button>

            {/* Notification Bell */}
            <button
              type="button"
              onClick={() => setNotifSheetOpen(true)}
              aria-label={`Open alerts and notifications (${alertCount})`}
              className="relative min-h-[36px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-800"
            >
              <Bell className="w-4 h-4" />
              {alertCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-orange-500 text-[9px] font-bold text-white flex items-center justify-center font-mono-num">
                  {alertCount > 9 ? '9+' : alertCount}
                </span>
              )}
            </button>

            {/* Profile / Quick Settings Button */}
            <button
              type="button"
              onClick={() => setProfileSheetOpen(true)}
              aria-label="Open profile, cloud sync, role switcher, theme, and language settings"
              className="relative min-h-[36px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-800"
            >
              <UserCircle2 className="w-5 h-5" />
              {firebaseUser && (
                <span
                  className={`absolute top-1.5 right-1 w-2 h-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                    isOffline ? 'bg-amber-500' : 'bg-orange-500'
                  }`}
                />
              )}
            </button>
          </div>
        </header>

        {/* MAIN SCROLLABLE CONTENT */}
        <main className="flex-1 pb-[72px]">
          {activeSubModule ? (
            <>
              {(activeSubModule === 'customers' ||
                activeSubModule === 'retailers' ||
                activeSubModule === 'suppliers' ||
                activeSubModule === 'udhaar') && (
                <PartiesModules
                  mode={activeSubModule}
                  state={state}
                  actions={partiesActions}
                />
              )}

              {(activeSubModule === 'inventory' ||
                activeSubModule === 'purchase' ||
                activeSubModule === 'payments' ||
                activeSubModule === 'offers' ||
                activeSubModule === 'cash_expenses' ||
                activeSubModule === 'returns') && (
                <OperationsModules
                  mode={activeSubModule}
                  state={state}
                  actions={operationsActions}
                />
              )}

              {(activeSubModule === 'reports' ||
                activeSubModule === 'staff_audit' ||
                activeSubModule === 'notes' ||
                activeSubModule === 'calculator' ||
                activeSubModule === 'calendar' ||
                activeSubModule === 'settings') && (
                <AnalyticsToolsModules
                  mode={activeSubModule}
                  state={state}
                  lang={lang}
                  activeRole={activeRole}
                  isOfflineSimulated={simulatedOffline}
                  onToggleOffline={() => setSimulatedOffline((v) => !v)}
                  actions={analyticsToolsActions}
                  cloud={cloudProps}
                />
              )}

              {activeSubModule === 'google_sheets' && (
                <GoogleSheetsView
                  state={state}
                  user={firebaseUser}
                  accessToken={workspaceAccessToken}
                  isOffline={isOffline}
                  authBusy={authBusy}
                  onSignIn={handleGoogleSignIn}
                  onAuthExpired={() => {
                    clearWorkspaceAccessToken();
                    setWorkspaceAccessToken(null);
                  }}
                  onImportProducts={handleImportProductsFromSheets}
                  onShowToast={showToast}
                />
              )}
            </>
          ) : (
            <>
              {activeTab === 'home' && (
                <HomeView
                  state={state}
                  lang={lang}
                  activeRole={activeRole}
                  onNavigateTab={selectMainTab}
                  onOpenModule={openModule}
                  onStartNewBill={() => {
                    setCart([]);
                    setSelectedPartyType('walkin');
                    setSelectedPartyId('');
                    selectMainTab('billing');
                  }}
                  onQuickAddProduct={() => {
                    setProductAddTrigger((n) => n + 1);
                    selectMainTab('products');
                  }}
                  onViewReceipt={(bill) => setReceiptBill(bill)}
                />
              )}

              {activeTab === 'billing' && (
                <BillingView
                  state={state}
                  lang={lang}
                  cart={cart}
                  priceMode={priceMode}
                  selectedPartyType={selectedPartyType}
                  selectedPartyId={selectedPartyId}
                  onChangeCart={setCart}
                  onChangePriceMode={setPriceMode}
                  onChangeParty={(type, id) => {
                    setSelectedPartyType(type);
                    setSelectedPartyId(id);
                  }}
                  onResetBill={() => {
                    setCart([]);
                    setSelectedPartyType('walkin');
                    setSelectedPartyId('');
                    setPriceMode('retail');
                  }}
                  onOpenScanner={() => selectMainTab('scanner')}
                  onCompleteCheckout={handleCompleteCheckout}
                />
              )}

              {activeTab === 'products' && (
                <ProductsView
                  products={state.products}
                  settings={state.settings}
                  lang={lang}
                  activeRole={activeRole}
                  prefillBarcode={prefillBarcode}
                  openAddTrigger={productAddTrigger}
                  onClearPrefillBarcode={() => setPrefillBarcode(null)}
                  onSaveProduct={handleSaveProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onGenerateProductQr={(product) => {
                    setScannerInit({ mode: 'generate', productId: product.id });
                    selectMainTab('scanner');
                  }}
                />
              )}

              {activeTab === 'scanner' && (
                <ScannerView
                  products={state.products}
                  settings={state.settings}
                  lang={lang}
                  initialMode={scannerInit.mode}
                  initialProductId={scannerInit.productId}
                  onConsumeInitialGenerator={() => setScannerInit({ mode: 'scan', productId: null })}
                  onAddProductToBill={handleAddScannedProductToBill}
                  onCreateNewWithBarcode={(code) => {
                    setPrefillBarcode(code);
                    selectMainTab('products');
                  }}
                  onShowToast={showToast}
                />
              )}

              {activeTab === 'more' && (
                <MoreGridView
                  state={state}
                  lang={lang}
                  onOpenModule={(mod) => setActiveSubModule(mod)}
                />
              )}
            </>
          )}
        </main>

        {/* FIXED 5-TAB BOTTOM NAVIGATION (60px height) */}
        <nav
          aria-label="Primary Bottom Navigation"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 h-[60px] grid grid-cols-5 items-center bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-orange-200/70 dark:border-slate-800 no-print"
        >
          {(
            [
              { id: 'home', icon: Home, label: t(lang, 'tabHome') },
              {
                id: 'billing',
                icon: Receipt,
                label: t(lang, 'tabBilling'),
                badge: cart.reduce((s, i) => s + i.qty, 0),
              },
              { id: 'products', icon: Package, label: t(lang, 'tabProducts') },
              { id: 'scanner', icon: ScanBarcode, label: t(lang, 'tabScanner') },
              { id: 'more', icon: LayoutGrid, label: t(lang, 'tabMore') },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectMainTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative h-full flex flex-col items-center justify-center gap-0.5 transition ${
                  active
                    ? 'text-orange-600 dark:text-orange-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-orange-500 dark:bg-orange-400" />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {'badge' in tab && tab.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-orange-500 text-white text-[9px] font-bold font-mono-num flex items-center justify-center">
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold leading-none whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* NON-INTRUSIVE TOAST */}
        {toastMsg && (
          <div
            role="status"
            className="fixed top-[64px] left-1/2 -translate-x-1/2 z-40 max-w-[390px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-lg no-print pointer-events-none"
          >
            {toastMsg}
          </div>
        )}

        {/* NOTIFICATION ALERTS SHEET */}
        <BottomSheet
          open={notifSheetOpen}
          onClose={() => setNotifSheetOpen(false)}
          title="Store Alerts"
          subtitle={`${lowStockProducts.length} low stock · ${pendingUpiBills.length} pending UPI checks`}
        >
          <div className="space-y-4">
            <div>
              <div className="text-xs font-bold text-slate-500 mb-2">
                Low / Out of Stock ({lowStockProducts.length})
              </div>
              {lowStockProducts.length === 0 ? (
                <div className="text-xs text-slate-500">All products stocked well.</div>
              ) : (
                <div className="space-y-1.5">
                  {lowStockProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setNotifSheetOpen(false);
                        openModule('inventory');
                      }}
                      className="w-full p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-center justify-between text-left"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {p.nameEn}
                        </div>
                        <div className="text-[11px] text-slate-500">Min threshold: {p.minStock}</div>
                      </div>
                      <span className="text-xs font-mono-num font-bold text-rose-700 dark:text-rose-400">
                        {p.stock} {p.unit}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-bold text-slate-500 mb-2">
                Pending Manual UPI Verification ({pendingUpiBills.length})
              </div>
              {pendingUpiBills.length === 0 ? (
                <div className="text-xs text-slate-500">All UPI payments verified.</div>
              ) : (
                <div className="space-y-1.5">
                  {pendingUpiBills.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setNotifSheetOpen(false);
                        openModule('payments');
                      }}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-left"
                    >
                      <div>
                        <div className="text-xs font-bold">
                          {b.invoiceNumber} · {b.upiProvider || 'UPI'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          UTR: {b.utrReference || 'Not entered'}
                        </div>
                      </div>
                      <span className="text-xs font-mono-num font-bold">
                        {formatINR(b.onlinePaid)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {pendingSyncCount > 0 && (
              <div className="rounded-xl bg-orange-50/80 dark:bg-slate-800 border border-orange-200/70 dark:border-slate-700 p-3 flex items-center justify-between">
                <div className="text-xs">
                  <div className="font-bold">{pendingSyncCount} offline changes queued</div>
                  <div className="text-slate-500">Stored safely in IndexedDB</div>
                </div>
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={() => {
                    analyticsToolsActions.onSyncNow();
                    setNotifSheetOpen(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:bg-slate-400 text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync
                </button>
              </div>
            )}
          </div>
        </BottomSheet>

        {/* PROFILE / QUICK SETTINGS BOTTOM SHEET */}
        <BottomSheet
          open={profileSheetOpen}
          onClose={() => setProfileSheetOpen(false)}
          title="Counter Profile & Preferences"
          subtitle={`${activeStaffMember.name} · ${activeRole}`}
        >
          <div className="space-y-4">
            {/* Custom Store / App Logo Manager */}
            <StoreLogoManager
              compact
              logo={state.settings.logo}
              storeName={state.settings.storeName}
              lang={lang}
              onSaveLogo={analyticsToolsActions.onSaveStoreLogo}
              onResetLogo={analyticsToolsActions.onResetStoreLogo}
            />

            {/* Firebase Cloud Sync & Google Sign-In */}
            <CloudSyncCard cloud={cloudProps} compact />

            {/* Language Switch */}
            <div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                Display Language
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`min-h-[44px] rounded-xl border text-xs font-bold transition ${
                    lang === 'en'
                      ? 'border-orange-500 bg-orange-500 text-white'
                      : 'border-orange-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  English (EN)
                </button>
                <button
                  type="button"
                  onClick={() => setLang('bn')}
                  className={`min-h-[44px] rounded-xl border text-xs font-bold transition ${
                    lang === 'bn'
                      ? 'border-orange-500 bg-orange-500 text-white'
                      : 'border-orange-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  বাংলা (Bengali)
                </button>
              </div>
            </div>

            {/* Theme Switch */}
            <div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                Appearance Theme
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition ${
                    theme === 'light'
                      ? 'border-orange-500 bg-orange-500 text-white'
                      : 'border-orange-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                  Light Mode
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition ${
                    theme === 'dark'
                      ? 'border-orange-500 bg-orange-500 text-white'
                      : 'border-orange-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  Dark Mode
                </button>
              </div>
            </div>

            {/* Role Switcher */}
            <div>
              <label
                htmlFor="role-switcher"
                className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Active Staff Role (Controls Cost & Profit Visibility)
              </label>
              <select
                id="role-switcher"
                value={activeRole}
                onChange={(e) => setActiveRole(e.target.value as StaffRole)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold"
              >
                {(['Super Admin', 'Manager', 'Cashier', 'Stock Manager', 'Accountant'] as StaffRole[]).map(
                  (role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  )
                )}
              </select>
            </div>

            {/* PWA Install */}
            <PWAInstallButton compact />

            {/* Full Store Settings Shortcut */}
            <button
              type="button"
              onClick={() => {
                setProfileSheetOpen(false);
                openModule('settings');
              }}
              className="w-full min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition"
            >
              Open Full Store Settings & Backup
            </button>

            <div className="flex items-start gap-2 rounded-xl bg-orange-50 dark:bg-slate-800/80 border border-orange-200/70 dark:border-slate-700 p-2.5 text-[11px] text-slate-600 dark:text-slate-300">
              <AlertTriangle className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
              <span>
                Physical Store POS · Offline-first IndexedDB storage with optional Firebase Cloud Firestore backup.
              </span>
            </div>
          </div>
        </BottomSheet>

        {/* PRINTABLE 58mm / 80mm / A4 RECEIPT MODAL */}
        <ReceiptModal
          bill={receiptBill}
          settings={state.settings}
          onClose={() => setReceiptBill(null)}
        />
      </div>
    </div>
  );
}
