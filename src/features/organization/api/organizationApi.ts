import type { OrgDocument } from "../types/org";

/**
 * Where the organization is kept. Today that is this browser (IndexedDB), so changes
 * are NOT shared between people or computers. To share them, replace the two functions
 * at the bottom with calls to a server; nothing else in the app needs to change.
 * docs/BACKEND.md describes the endpoints and the permission checks a server must make.
 */
const DB = "org-chart";
const STORE = "documents";
const KEY = "organization";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Storage is in use by another tab."));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const organizationApi = {
  load: async (): Promise<OrgDocument | null> => {
    const doc = await run<OrgDocument | undefined>("readonly", (s) => s.get(KEY));
    return doc?.data?.people ? doc : null;
  },
  save: async (doc: OrgDocument): Promise<void> => {
    await run("readwrite", (s) => s.put(doc, KEY));
  },
};
