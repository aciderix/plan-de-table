import { AppDataState } from '../types/plan';

const DB_NAME = 'planrepas_mas_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const STATE_KEY = 'app_state_v1';
const LS_BACKUP_KEY = 'planrepas_mas_state_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadAppState(): Promise<AppDataState | null> {
  try {
    const db = await openDb();
    const state = await new Promise<AppDataState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as AppDataState) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (state) return state;
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = localStorage.getItem(LS_BACKUP_KEY);
    if (raw) return JSON.parse(raw) as AppDataState;
  } catch {
    // Ignore parse error
  }
  return null;
}

export async function saveAppState(state: AppDataState): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage if IndexedDB fails
  }

  try {
    localStorage.setItem(LS_BACKUP_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota exceeded if large photos are stored in IndexedDB
  }
}

export function exportBackupJson(state: AppDataState): void {
  const payload = {
    app: 'PlanRepas MAS',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `planrepas-mas-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function validateBackupPayload(raw: unknown): AppDataState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const candidate = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Partial<AppDataState>;
  if (
    Array.isArray(candidate.houses) &&
    Array.isArray(candidate.configurations) &&
    Array.isArray(candidate.residents) &&
    typeof candidate.activeHouseId === 'string'
  ) {
    return {
      houses: candidate.houses,
      configurations: candidate.configurations,
      residents: candidate.residents,
      customTemplates: Array.isArray(candidate.customTemplates) ? candidate.customTemplates : [],
      activeHouseId: candidate.activeHouseId,
    };
  }
  return null;
}
