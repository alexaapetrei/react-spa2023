import { mediaIdFromHash } from "./keys.ts";
import { userStore } from "./store.ts";
import type { MediaId, MediaQuota, MediaRecord, MediaStore } from "./types.ts";

export const MEDIA_DB_NAME = "urssur-media-v1";

const MEDIA_DB_VERSION = 1;
const BLOBS_STORE = "blobs";
const MEDIA_TABLE = "media";

const FNV_OFFSET_BASIS = 0xcb_f2_9c_e4_84_22_23_25n;
const FNV_PRIME = 0x1_00_00_00_01_b3n;
const FNV_MASK = 0xff_ff_ff_ff_ff_ff_ff_ffn;

const ignore = (): undefined => undefined;

let connection: Promise<IDBDatabase> | undefined;
let storageRequested = false;

const pendingPuts = new Map<string, Promise<MediaId>>();

const openConnection = (): Promise<IDBDatabase> => {
  const active = connection;
  if (active !== undefined) {
    return active;
  }
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable."));
  }
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        db.createObjectStore(BLOBS_STORE);
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Failed to open the media database."));
    };
  });
  connection = opening;
  void opening.catch(() => {
    if (connection === opening) {
      connection = undefined;
    }
  });
  return opening;
};

const toHex = (buffer: ArrayBuffer): string => {
  const view = new Uint8Array(buffer);
  let hex = "";
  for (const byte of view) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
};

const fallbackHash = (bytes: Uint8Array): string => {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * FNV_PRIME) & FNV_MASK;
  }
  return hash.toString(16).padStart(64, "0");
};

const hashBlob = async (blob: Blob): Promise<MediaId> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const subtle = globalThis.crypto?.subtle;
  if (subtle !== undefined && typeof subtle.digest === "function") {
    return mediaIdFromHash(toHex(await subtle.digest("SHA-256", bytes)));
  }
  return mediaIdFromHash(fallbackHash(bytes));
};

const measure = async (
  blob: Blob
): Promise<{ width: number; height: number }> => {
  const create = globalThis.createImageBitmap;
  if (typeof create !== "function") {
    return { width: 0, height: 0 };
  }
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await create(blob);
    return { width: bitmap.width, height: bitmap.height };
  } catch {
    return { width: 0, height: 0 };
  } finally {
    bitmap?.close();
  }
};

const readBlob = async (id: MediaId): Promise<Blob | undefined> => {
  const db = await openConnection();
  return await new Promise<Blob | undefined>((resolve, reject) => {
    const request = db
      .transaction(BLOBS_STORE, "readonly")
      .objectStore(BLOBS_STORE)
      .get(id);
    request.onsuccess = () => {
      resolve(request.result as Blob | undefined);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Failed to read media bytes."));
    };
  });
};

const hasBlob = async (id: MediaId): Promise<boolean> => {
  const db = await openConnection();
  return await new Promise<boolean>((resolve, reject) => {
    const request = db
      .transaction(BLOBS_STORE, "readonly")
      .objectStore(BLOBS_STORE)
      .count(id);
    request.onsuccess = () => {
      resolve(request.result > 0);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Failed to inspect media bytes."));
    };
  });
};

const writeBlob = async (id: MediaId, blob: Blob): Promise<void> => {
  const db = await openConnection();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(BLOBS_STORE, "readwrite");
    transaction.objectStore(BLOBS_STORE).put(blob, id);
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? new Error("Failed to store media bytes."));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("Failed to store media bytes."));
    };
  });
};

const removeBlob = async (id: MediaId): Promise<void> => {
  const db = await openConnection();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(BLOBS_STORE, "readwrite");
    transaction.objectStore(BLOBS_STORE).delete(id);
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? new Error("Failed to remove media bytes."));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("Failed to remove media bytes."));
    };
  });
};

const blobKeys = async (): Promise<IDBValidKey[]> => {
  const db = await openConnection();
  return await new Promise<IDBValidKey[]>((resolve, reject) => {
    const request = db
      .transaction(BLOBS_STORE, "readonly")
      .objectStore(BLOBS_STORE)
      .getAllKeys();
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Failed to list media bytes."));
    };
  });
};

const readRecord = (id: MediaId): MediaRecord | undefined => {
  const store = userStore();
  if (!store.hasRow(MEDIA_TABLE, id)) {
    return undefined;
  }
  const row = store.getRow(MEDIA_TABLE, id);
  return {
    id,
    mime: typeof row.mime === "string" ? row.mime : "",
    bytes: typeof row.bytes === "number" ? row.bytes : 0,
    width: typeof row.width === "number" ? row.width : 0,
    height: typeof row.height === "number" ? row.height : 0,
    createdAt: typeof row.createdAt === "number" ? row.createdAt : 0,
  };
};

export const persist = async (): Promise<boolean> => {
  try {
    if (typeof navigator === "undefined") {
      return false;
    }
    const { storage } = navigator;
    if (storage === undefined || typeof storage.persist !== "function") {
      return false;
    }
    return await storage.persist();
  } catch {
    return false;
  }
};

export const quota = async (): Promise<MediaQuota | null> => {
  try {
    if (typeof navigator === "undefined") {
      return null;
    }
    const { storage } = navigator;
    if (storage === undefined || typeof storage.estimate !== "function") {
      return null;
    }
    const estimate = await storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
};

const requestPersistence = (): void => {
  if (storageRequested) {
    return;
  }
  storageRequested = true;
  void persist().catch(ignore);
};

const storeBlob = async (id: MediaId, blob: Blob): Promise<MediaId> => {
  if (userStore().hasRow(MEDIA_TABLE, id) && (await hasBlob(id))) {
    return id;
  }
  const dimensions = await measure(blob);
  await writeBlob(id, blob);
  userStore().setRow(MEDIA_TABLE, id, {
    mime: blob.type || "application/octet-stream",
    bytes: blob.size,
    width: dimensions.width,
    height: dimensions.height,
    createdAt: Date.now(),
  });
  requestPersistence();
  return id;
};

const put = async (blob: Blob): Promise<MediaId> => {
  const id = await hashBlob(blob);
  const pending = pendingPuts.get(id);
  if (pending !== undefined) {
    return pending;
  }
  const task = storeBlob(id, blob).finally(() => {
    pendingPuts.delete(id);
  });
  pendingPuts.set(id, task);
  return task;
};

const get = async (id: MediaId): Promise<Blob | undefined> => readBlob(id);

const getRecord = async (id: MediaId): Promise<MediaRecord | undefined> =>
  readRecord(id);

const has = async (id: MediaId): Promise<boolean> => hasBlob(id);

const remove = async (id: MediaId): Promise<void> => {
  await removeBlob(id);
  userStore().delRow(MEDIA_TABLE, id);
};

const sweep = async (referenced: Iterable<MediaId>): Promise<number> => {
  try {
    const keep = new Set<string>();
    for (const id of referenced) {
      keep.add(id);
    }
    const candidates = new Set<string>();
    for (const key of await blobKeys()) {
      if (typeof key === "string" && !keep.has(key)) {
        candidates.add(key);
      }
    }
    const store = userStore();
    for (const rowId of store.getRowIds(MEDIA_TABLE)) {
      if (!keep.has(rowId)) {
        candidates.add(rowId);
      }
    }
    if (candidates.size === 0) {
      return 0;
    }
    const db = await openConnection();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(BLOBS_STORE, "readwrite");
      const objectStore = transaction.objectStore(BLOBS_STORE);
      for (const id of candidates) {
        objectStore.delete(id);
      }
      transaction.oncomplete = () => {
        resolve();
      };
      transaction.onerror = () => {
        reject(transaction.error ?? new Error("Failed to sweep media bytes."));
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error("Failed to sweep media bytes."));
      };
    });
    store.transaction(() => {
      for (const id of candidates) {
        store.delRow(MEDIA_TABLE, id);
      }
    });
    return candidates.size;
  } catch {
    return 0;
  }
};

export const mediaStore: MediaStore = {
  put,
  get,
  getRecord,
  has,
  delete: remove,
  sweep,
  quota,
  persist,
};

export const putMedia = (blob: Blob): Promise<MediaId> => mediaStore.put(blob);

export const getMedia = (id: MediaId): Promise<Blob | undefined> =>
  mediaStore.get(id);

export const getMediaRecord = (id: MediaId): Promise<MediaRecord | undefined> =>
  mediaStore.getRecord(id);

export const hasMedia = (id: MediaId): Promise<boolean> => mediaStore.has(id);

export const deleteMedia = (id: MediaId): Promise<void> =>
  mediaStore.delete(id);

export const sweepMedia = (referenced: Iterable<MediaId>): Promise<number> =>
  mediaStore.sweep(referenced);

export const mediaQuota = (): Promise<MediaQuota | null> => mediaStore.quota();
