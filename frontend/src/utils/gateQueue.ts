export interface QueuedGateScan {
  clientScanId: string;
  eventId: string;
  volunteerId: string;
  qrToken: string;
  scannedAt: string;
  deviceId: string;
}

const DB_NAME = 'campusflow_gate_queue';
const STORE_NAME = 'pending_scans';
const DB_VERSION = 1;

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'clientScanId' });
        store.createIndex('volunteerId', 'volunteerId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueScan(item: QueuedGateScan): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listPendingScans(volunteerId: string, eventId?: string): Promise<QueuedGateScan[]> {
  const db = await openQueueDb();
  const items = await new Promise<QueuedGateScan[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const idx = tx.objectStore(STORE_NAME).index('volunteerId');
    const req = idx.getAll(volunteerId);
    req.onsuccess = () => resolve((req.result as QueuedGateScan[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return eventId ? items.filter((i) => i.eventId === eventId) : items;
}

export async function removeScans(clientScanIds: string[]): Promise<void> {
  if (clientScanIds.length === 0) return;
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const id of clientScanIds) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearAllOnLogout(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
