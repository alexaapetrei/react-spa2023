import type { Store } from "tinybase";

import { mediaIdFromHash } from "./keys.ts";
import type { MediaId, MediaQuota, MediaRecord, MediaStore } from "./types.ts";

export const MEDIA_DB_NAME = "urssur-media-v1";

const MEDIA_DB_VERSION = 1;
const BLOBS_STORE = "blobs";
const MEDIA_TABLE = "media";
const BYTE_BITS = 8;

const FNV_OFFSET_BASIS = 0xcb_f2_9c_e4_84_22_23_25n;
const FNV_PRIME = 0x1_00_00_00_01_b3n;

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
  const {
    promise: opening,
    resolve,
    reject,
  } = Promise.withResolvers<IDBDatabase>();
  const request = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
  request.addEventListener("upgradeneeded", () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(BLOBS_STORE)) {
      db.createObjectStore(BLOBS_STORE);
    }
  });
  request.addEventListener("success", () => {
    resolve(request.result);
  });
  request.addEventListener("error", () => {
    reject(request.error ?? new Error("Failed to open the media database."));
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

const xorByte = (left: number, right: number): number => {
  let result = 0;
  let place = 1;
  let first = left;
  let second = right;
  for (let index = 0; index < BYTE_BITS; index += 1) {
    if (first % 2 !== second % 2) {
      result += place;
    }
    first = Math.floor(first / 2);
    second = Math.floor(second / 2);
    place *= 2;
  }
  return result;
};

const fallbackHash = (bytes: Uint8Array): string => {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of bytes) {
    const high = (hash / 256n) * 256n;
    const low = Number(hash - high);
    hash = BigInt.asUintN(64, (high + BigInt(xorByte(low, byte))) * FNV_PRIME);
  }
  return hash.toString(16).padStart(64, "0");
};

export const hashContentBytes = async (bytes: Uint8Array): Promise<string> => {
  const subtle = globalThis.crypto?.subtle;
  if (subtle !== undefined && typeof subtle.digest === "function") {
    return toHex(await subtle.digest("SHA-256", new Uint8Array(bytes)));
  }
  return fallbackHash(bytes);
};

const hashBlob = async (blob: Blob): Promise<MediaId> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return mediaIdFromHash(await hashContentBytes(bytes));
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

const isBlobValue = (value: unknown): value is Blob =>
  typeof value === "object" &&
  value !== null &&
  "arrayBuffer" in value &&
  "size" in value &&
  "type" in value &&
  typeof value.arrayBuffer === "function" &&
  typeof value.size === "number" &&
  typeof value.type === "string";

const readBlob = async (id: MediaId): Promise<Blob | undefined> => {
  const db = await openConnection();
  const { promise, resolve, reject } = Promise.withResolvers<
    Blob | undefined
  >();
  const request = db
    .transaction(BLOBS_STORE, "readonly")
    .objectStore(BLOBS_STORE)
    .get(id);
  request.addEventListener("success", () => {
    const result: unknown = request.result;
    resolve(isBlobValue(result) ? result : undefined);
  });
  request.addEventListener("error", () => {
    reject(request.error ?? new Error("Failed to read media bytes."));
  });
  return promise;
};

const hasBlob = async (id: MediaId): Promise<boolean> => {
  const db = await openConnection();
  const { promise, resolve, reject } = Promise.withResolvers<boolean>();
  const request = db
    .transaction(BLOBS_STORE, "readonly")
    .objectStore(BLOBS_STORE)
    .count(id);
  request.addEventListener("success", () => {
    resolve(request.result > 0);
  });
  request.addEventListener("error", () => {
    reject(request.error ?? new Error("Failed to inspect media bytes."));
  });
  return promise;
};

const writeBlob = async (id: MediaId, blob: Blob): Promise<void> => {
  const db = await openConnection();
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  const transaction = db.transaction(BLOBS_STORE, "readwrite");
  transaction.objectStore(BLOBS_STORE).put(blob, id);
  transaction.addEventListener("complete", () => {
    resolve(undefined);
  });
  transaction.addEventListener("error", () => {
    reject(transaction.error ?? new Error("Failed to store media bytes."));
  });
  transaction.addEventListener("abort", () => {
    reject(transaction.error ?? new Error("Failed to store media bytes."));
  });
  await promise;
};

const removeBlob = async (id: MediaId): Promise<void> => {
  const db = await openConnection();
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  const transaction = db.transaction(BLOBS_STORE, "readwrite");
  transaction.objectStore(BLOBS_STORE).delete(id);
  transaction.addEventListener("complete", () => {
    resolve(undefined);
  });
  transaction.addEventListener("error", () => {
    reject(transaction.error ?? new Error("Failed to remove media bytes."));
  });
  transaction.addEventListener("abort", () => {
    reject(transaction.error ?? new Error("Failed to remove media bytes."));
  });
  await promise;
};

const blobKeys = async (): Promise<IDBValidKey[]> => {
  const db = await openConnection();
  const { promise, resolve, reject } = Promise.withResolvers<IDBValidKey[]>();
  const request = db
    .transaction(BLOBS_STORE, "readonly")
    .objectStore(BLOBS_STORE)
    .getAllKeys();
  request.addEventListener("success", () => {
    resolve(request.result);
  });
  request.addEventListener("error", () => {
    reject(request.error ?? new Error("Failed to list media bytes."));
  });
  return promise;
};

const readRecord = (store: Store, id: MediaId): MediaRecord | undefined => {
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

const storeBlob = async (
  store: Store,
  id: MediaId,
  blob: Blob
): Promise<MediaId> => {
  if (store.hasRow(MEDIA_TABLE, id) && (await hasBlob(id))) {
    return id;
  }
  const dimensions = await measure(blob);
  await writeBlob(id, blob);
  store.setRow(MEDIA_TABLE, id, {
    mime: blob.type || "application/octet-stream",
    bytes: blob.size,
    width: dimensions.width,
    height: dimensions.height,
    createdAt: Date.now(),
  });
  requestPersistence();
  return id;
};

const put = async (store: Store, blob: Blob): Promise<MediaId> => {
  const id = await hashBlob(blob);
  const pending = pendingPuts.get(id);
  if (pending !== undefined) {
    return pending;
  }
  const task = storeBlob(store, id, blob).finally(() => {
    pendingPuts.delete(id);
  });
  pendingPuts.set(id, task);
  return task;
};

const get = readBlob;

const getRecord = (
  store: Store,
  id: MediaId
): Promise<MediaRecord | undefined> => Promise.resolve(readRecord(store, id));

const has = hasBlob;

const remove = async (store: Store, id: MediaId): Promise<void> => {
  await removeBlob(id);
  store.delRow(MEDIA_TABLE, id);
};

const sweep = async (
  store: Store,
  referenced: Iterable<MediaId>
): Promise<number> => {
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
    for (const rowId of store.getRowIds(MEDIA_TABLE)) {
      if (!keep.has(rowId)) {
        candidates.add(rowId);
      }
    }
    if (candidates.size === 0) {
      return 0;
    }
    const db = await openConnection();
    const { promise, resolve, reject } = Promise.withResolvers<undefined>();
    const transaction = db.transaction(BLOBS_STORE, "readwrite");
    const objectStore = transaction.objectStore(BLOBS_STORE);
    for (const id of candidates) {
      objectStore.delete(id);
    }
    transaction.addEventListener("complete", () => {
      resolve(undefined);
    });
    transaction.addEventListener("error", () => {
      reject(transaction.error ?? new Error("Failed to sweep media bytes."));
    });
    transaction.addEventListener("abort", () => {
      reject(transaction.error ?? new Error("Failed to sweep media bytes."));
    });
    await promise;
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

export const createMediaStore = (store: Store): MediaStore => ({
  put: (blob) => put(store, blob),
  get,
  getRecord: (id) => getRecord(store, id),
  has,
  delete: (id) => remove(store, id),
  sweep: (referenced) => sweep(store, referenced),
  quota,
  persist,
});

export const putMedia = (blob: Blob, store: Store): Promise<MediaId> =>
  put(store, blob);

export const getMedia = readBlob;

export const getMediaRecord = (
  id: MediaId,
  store: Store
): Promise<MediaRecord | undefined> => getRecord(store, id);

export const hasMedia = (id: MediaId): Promise<boolean> => has(id);

export const deleteMedia = (id: MediaId, store: Store): Promise<void> =>
  remove(store, id);

export const sweepMedia = (
  referenced: Iterable<MediaId>,
  store: Store
): Promise<number> => sweep(store, referenced);

export const mediaQuota = (): Promise<MediaQuota | null> => quota();
