import "fake-indexeddb/auto";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

import { mediaIdFromHash } from "./keys.ts";
import { MEDIA_DB_NAME, createMediaStore } from "./media.ts";
import { createUserStore } from "./store.ts";
import type { MediaId } from "./types.ts";

const store = createUserStore();
const mediaStore = createMediaStore(store);

const nodeBuffer = await vi.importActual<{
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
}>("node:buffer");

const nodeEvents = await vi.importActual<{
  once: (target: EventTarget, eventName: string) => Promise<unknown[]>;
}>("node:events");

const nodeCrypto = await vi.importActual<{
  webcrypto: Crypto;
  createHash: (algorithm: string) => {
    update: (value: Uint8Array) => { digest: (encoding: "hex") => string };
  };
}>("node:crypto");

const PNG_A =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const PNG_B =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const decode = (value: string): Uint8Array =>
  Uint8Array.from(atob(value), (character) => character.codePointAt(0) ?? 0);

const pngBlob = (value: string): Blob =>
  new nodeBuffer.Blob([decode(value)], { type: "image/png" });

const sha256 = (value: string): string =>
  nodeCrypto.createHash("sha256").update(decode(value)).digest("hex");

const mediaRows = (): string[] => store.getRowIds("media");

const asBytes = async (blob: Blob | undefined): Promise<number[]> => {
  if (blob === undefined) {
    return [];
  }
  return [...new Uint8Array(await blob.arrayBuffer())];
};

const openMediaDb = async (): Promise<IDBDatabase> => {
  const request = indexedDB.open(MEDIA_DB_NAME);
  await nodeEvents.once(request, "success");
  return request.result;
};

const countBlobs = async (db: IDBDatabase): Promise<number> => {
  if (!db.objectStoreNames.contains("blobs")) {
    return 0;
  }
  const request = db
    .transaction("blobs", "readonly")
    .objectStore("blobs")
    .count();
  await nodeEvents.once(request, "success");
  return request.result;
};

const blobCount = async (): Promise<number> => {
  const db = await openMediaDb();
  try {
    return await countBlobs(db);
  } finally {
    db.close();
  }
};

const setStorage = (value: unknown): void => {
  Object.defineProperty(navigator, "storage", {
    value,
    configurable: true,
    writable: true,
  });
};

const anyNumber = (): unknown => expect.any(Number);

describe("media store", () => {
  beforeEach(async () => {
    await mediaStore.sweep([]);
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "storage");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("round-trips a blob and its metadata", async () => {
    vi.stubGlobal("crypto", nodeCrypto.webcrypto);
    const source = pngBlob(PNG_A);
    const id = await mediaStore.put(source);
    const stored = await mediaStore.get(id);
    const record = await mediaStore.getRecord(id);

    expect({
      id: id === sha256(PNG_A),
      bytes: await asBytes(stored),
      record,
      has: await mediaStore.has(id),
    }).toStrictEqual({
      id: true,
      bytes: await asBytes(source),
      record: {
        id,
        mime: "image/png",
        bytes: source.size,
        width: 0,
        height: 0,
        createdAt: anyNumber(),
      },
      has: true,
    });
  });

  it("stores identical bytes only once", async () => {
    const first = await mediaStore.put(pngBlob(PNG_A));
    const second = await mediaStore.put(pngBlob(PNG_A));

    expect({
      sameId: second,
      rows: mediaRows(),
      blobs: await blobCount(),
    }).toStrictEqual({
      sameId: first,
      rows: [first],
      blobs: 1,
    });
  });

  it("dedupes concurrent writes of identical bytes", async () => {
    const [first, second] = await Promise.all([
      mediaStore.put(pngBlob(PNG_A)),
      mediaStore.put(pngBlob(PNG_A)),
    ]);

    expect({
      sameId: second === first,
      rows: mediaRows(),
      blobs: await blobCount(),
    }).toStrictEqual({
      sameId: true,
      rows: [first],
      blobs: 1,
    });
  });

  it("deletes the blob and the metadata row", async () => {
    const id = await mediaStore.put(pngBlob(PNG_A));

    await mediaStore.delete(id);

    expect({
      blob: await mediaStore.get(id),
      record: await mediaStore.getRecord(id),
      has: await mediaStore.has(id),
      rows: mediaRows(),
      blobs: await blobCount(),
    }).toStrictEqual({
      blob: undefined,
      record: undefined,
      has: false,
      rows: [],
      blobs: 0,
    });
  });

  it("sweeps only unreferenced media", async () => {
    const kept = await mediaStore.put(pngBlob(PNG_A));
    const orphan = await mediaStore.put(pngBlob(PNG_B));

    const removed = await mediaStore.sweep([kept]);

    expect({
      removed,
      kept: (await mediaStore.get(kept)) !== undefined,
      orphan: await mediaStore.get(orphan),
      orphanRecord: await mediaStore.getRecord(orphan),
      rows: mediaRows(),
      blobs: await blobCount(),
      rerun: await mediaStore.sweep([kept]),
    }).toStrictEqual({
      removed: 1,
      kept: true,
      orphan: undefined,
      orphanRecord: undefined,
      rows: [kept],
      blobs: 1,
      rerun: 0,
    });
  });

  it("never throws from sweep", async () => {
    const hostile: Iterable<MediaId> = {
      [Symbol.iterator]: () => {
        throw new Error("boom");
      },
    };

    await expect(mediaStore.sweep(hostile)).resolves.toBe(0);
  });

  it("returns null from quota when the storage API is missing", async () => {
    await expect(mediaStore.quota()).resolves.toBeNull();
  });

  it("maps the storage estimate to usage and quota", async () => {
    setStorage({ estimate: () => ({ usage: 123, quota: 4096 }) });

    await expect(mediaStore.quota()).resolves.toStrictEqual({
      usage: 123,
      quota: 4096,
    });
  });

  it("never throws from quota", async () => {
    setStorage({
      estimate: () => {
        throw new Error("estimate failed");
      },
    });

    await expect(mediaStore.quota()).resolves.toBeNull();
  });

  it("hashes bytes with SHA-256 when crypto.subtle is available", async () => {
    vi.stubGlobal("crypto", nodeCrypto.webcrypto);

    await expect(mediaStore.put(pngBlob(PNG_A))).resolves.toBe(sha256(PNG_A));
  });

  it("falls back to a deterministic hash without crypto.subtle", async () => {
    vi.stubGlobal("crypto", {});
    const first = await mediaStore.put(pngBlob(PNG_A));
    const repeated = await mediaStore.put(pngBlob(PNG_A));
    const other = await mediaStore.put(pngBlob(PNG_B));

    expect({
      first: /^[0-9a-f]{64}$/u.test(first),
      repeated: repeated === first,
      distinct: other !== first,
    }).toStrictEqual({ first: true, repeated: true, distinct: true });
  });

  it("records zero dimensions when createImageBitmap is unavailable", async () => {
    vi.stubGlobal("createImageBitmap", undefined);

    const id = await mediaStore.put(pngBlob(PNG_A));
    const record = await mediaStore.getRecord(id);

    expect({ width: record?.width, height: record?.height }).toStrictEqual({
      width: 0,
      height: 0,
    });
  });

  it("records decoded dimensions and closes the bitmap", async () => {
    const close = vi.fn<() => void>();
    vi.stubGlobal("createImageBitmap", () => ({
      width: 640,
      height: 480,
      close,
    }));

    const id = await mediaStore.put(pngBlob(PNG_A));
    const record = await mediaStore.getRecord(id);

    expect({
      width: record?.width,
      height: record?.height,
      closed: close.mock.calls.length,
    }).toStrictEqual({ width: 640, height: 480, closed: 1 });
  });

  it("rejects with a plain Error when IndexedDB is unavailable", async () => {
    vi.resetModules();
    vi.stubGlobal("indexedDB", undefined);
    const fresh = await import("./media.ts");
    const cause = await fresh
      .getMedia(mediaIdFromHash("missing"))
      .catch((error: unknown) => error);

    expect(cause).toBeInstanceOf(Error);
    expect(cause).not.toBeInstanceOf(TypeError);
    expect(cause).toMatchObject({ message: "IndexedDB is unavailable." });
  });

  it("shares one connection across concurrent reads", async () => {
    vi.resetModules();
    const fresh = await import("./media.ts");
    const media = fresh.createMediaStore(store);
    const id = mediaIdFromHash("missing");

    const [first, second] = await Promise.all([media.get(id), media.get(id)]);

    expect([first, second]).toStrictEqual([undefined, undefined]);
  });

  it("requests persistent storage once per session", async () => {
    vi.resetModules();
    const fresh = await import("./media.ts");
    const persist = vi.fn<() => Promise<boolean>>(
      async () => await Promise.resolve(true)
    );
    setStorage({ persist });

    const freshMedia = fresh.createMediaStore(store);
    await freshMedia.put(pngBlob(PNG_A));
    await freshMedia.put(pngBlob(PNG_B));

    expect(persist).toHaveBeenCalledOnce();
  });
});
