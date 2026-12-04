// I pacchetti importati, in IndexedDB: si salva lo zip com'è (così si può riesportare), come
// ArrayBuffer e non Blob, più affidabile su Safari.

export interface StoredPack {
  id: string;
  title: string;
  version: string;
  sourceLang: string;
  targetLang: string;
  importedAt: number;
  size: number;
  zip: ArrayBuffer;
}

const DB_NAME = "vokabruecke";
const STORE = "packs";
// Senza risposta l'avvio dell'app resterebbe fermo (capita su Safari).
const OPEN_TIMEOUT_MS = 4000;

export const isStoreAvailable = (): boolean => typeof indexedDB !== "undefined";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("IndexedDB non risponde")), OPEN_TIMEOUT_MS);
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => {
      clearTimeout(timeout);
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timeout);
      reject(request.error);
    };
  });
}

// La promessa si risolve a transazione conclusa, quando la scrittura è al sicuro.
async function run<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function listStored(): Promise<StoredPack[]> {
  return isStoreAvailable() ? run("readonly", (store) => store.getAll()) : [];
}

export async function savePack(pack: StoredPack): Promise<void> {
  await run("readwrite", (store) => store.put(pack));
}

export async function deletePack(id: string): Promise<void> {
  await run("readwrite", (store) => store.delete(id));
}
