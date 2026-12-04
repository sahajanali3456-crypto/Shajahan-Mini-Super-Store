import { PosAppState } from '../types';
import {
  buildTransactionsResetState,
  createCleanFactoryState,
  createSeedState,
} from '../data/seedData';

const DB_NAME = 'shajahan_mini_super_store_pos_v1';
const DB_VERSION = 1;
const STORE_NAME = 'app_collections';

const COLLECTION_KEYS: (keyof PosAppState)[] = [
  'products',
  'bills',
  'customers',
  'retailers',
  'suppliers',
  'purchases',
  'expenses',
  'cashRegister',
  'offers',
  'stockMovements',
  'returns',
  'notes',
  'calendarEvents',
  'staff',
  'auditLogs',
  'syncQueue',
  'settings',
  'nextInvoiceSeq',
  'nextPurchaseSeq',
];

const TRANSACTIONAL_KEYS: (keyof PosAppState)[] = [
  'bills',
  'purchases',
  'expenses',
  'cashRegister',
  'stockMovements',
  'returns',
  'notes',
  'calendarEvents',
  'syncQueue',
  'auditLogs',
];

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

function deleteIndexedDbByName(name: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = setTimeout(done, 1200);
    const finish = () => {
      clearTimeout(timer);
      done();
    };
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = finish;
      req.onerror = finish;
      req.onblocked = finish;
    } catch {
      finish();
    }
  });
}

export async function loadPosStateFromDb(): Promise<PosAppState> {
  const seed = createSeedState();
  try {
    const db = await openDatabase();
    return await new Promise<PosAppState>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const loaded: Partial<PosAppState> = {};
      let foundAny = false;

      let completed = 0;
      for (const key of COLLECTION_KEYS) {
        const req = store.get(key);
        req.onsuccess = () => {
          if (req.result !== undefined) {
            (loaded as Record<string, unknown>)[key] = req.result;
            foundAny = true;
          }
          completed++;
          if (completed === COLLECTION_KEYS.length) {
            db.close();
            if (!foundAny) {
              // First launch: persist seed data asynchronously
              savePosStateToDb(seed).catch(() => {});
              resolve(seed);
            } else {
              resolve({
                ...seed,
                ...loaded,
                settings: { ...seed.settings, ...(loaded.settings || {}) },
              });
            }
          }
        };
        req.onerror = () => {
          completed++;
          if (completed === COLLECTION_KEYS.length) {
            db.close();
            resolve(seed);
          }
        };
      }
    });
  } catch {
    return seed;
  }
}

export async function savePosStateToDb(state: PosAppState): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const key of COLLECTION_KEYS) {
        store.put(state[key], key);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('IndexedDB write failed'));
      };
    });
  } catch {
    // Graceful fallback if IndexedDB quota/privacy mode blocks writes
  }
}

export async function resetPosDatabase(): Promise<PosAppState> {
  const fresh = createSeedState();
  await savePosStateToDb(fresh);
  return fresh;
}

/**
 * Option A: Reset Transactions Only.
 * Explicitly clears transactional keys in IndexedDB, resets party Udhaar ledgers,
 * and persists the clean master data (Store Profile, Logo, Products, Parties, Staff).
 */
export async function resetTransactionsOnlyInDb(
  current: PosAppState,
  actorName: string
): Promise<PosAppState> {
  const nextState = buildTransactionsResetState(current, actorName);
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const key of TRANSACTIONAL_KEYS) {
        store.delete(key);
      }
      for (const key of COLLECTION_KEYS) {
        store.put(nextState[key], key);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('IndexedDB transactional reset failed'));
      };
    });
  } catch {
    await savePosStateToDb(nextState);
  }
  return nextState;
}

/**
 * Option B: Full Factory Reset.
 * Wipes all IndexedDB app databases and localStorage/sessionStorage data,
 * then reinitializes IndexedDB with a completely fresh, empty POS state.
 */
export async function fullFactoryResetDatabase(): Promise<PosAppState> {
  // 1. Delete primary POS IndexedDB database and any additional browser IndexedDB databases
  await deleteIndexedDbByName(DB_NAME);
  try {
    if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      for (const info of dbs) {
        if (info.name && info.name !== DB_NAME) {
          await deleteIndexedDbByName(info.name);
        }
      }
    }
  } catch {
    // indexedDB.databases() may not be supported on all Android WebViews
  }

  // 2. Wipe localStorage and sessionStorage
  try {
    localStorage.clear();
  } catch {
    // ignore storage quota/privacy restrictions
  }
  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }

  // 3. Reinitialize database with clean empty factory state so reload stays clean
  const cleanState = createCleanFactoryState();
  await savePosStateToDb(cleanState);
  return cleanState;
}

