import "fake-indexeddb/auto";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

import {
  LEGACY_MIGRATION_VERSION,
  migrateLegacy,
  readLegacySnapshot,
} from "./migrate-legacy.ts";
import { userStore } from "./store.ts";
import type { CustomQuestionDraft } from "./types.ts";

const LEGACY_DB_NAME = "urssur-custom-questions";
const LEGACY_STORE_NAME = "records";
const LEGACY_QUESTIONS_KEY = "custom-questions";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const nodeBuffer = (await vi.importActual("node:buffer")) as {
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
};

const pngBlob = (bytes: number[], type: string): Blob =>
  new nodeBuffer.Blob([new Uint8Array(bytes)], { type });

const memoryStorage = (initial: Record<string, string> = {}): Storage => {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
};

const legacyQuestion = (
  id: string,
  categoria: string,
  v: unknown,
  q: unknown,
  ans: Record<string, unknown>
): Record<string, unknown> => ({ id, categoria, v, q, ans });

const removeLegacyDatabase = (): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(LEGACY_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });

const seedLegacyDatabase = (questions: unknown[]): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(LEGACY_DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        request.result.createObjectStore(LEGACY_STORE_NAME);
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction(LEGACY_STORE_NAME, "readwrite");
      transaction
        .objectStore(LEGACY_STORE_NAME)
        .put(questions, LEGACY_QUESTIONS_KEY);
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });

const readLegacyDatabase = (): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(LEGACY_DB_NAME);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        database.close();
        resolve(undefined);
        return;
      }
      const transaction = database.transaction(LEGACY_STORE_NAME, "readonly");
      const get = transaction
        .objectStore(LEGACY_STORE_NAME)
        .get(LEGACY_QUESTIONS_KEY);
      let value: unknown;
      get.onsuccess = () => {
        value = get.result;
      };
      transaction.oncomplete = () => {
        database.close();
        resolve(value);
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });

const bytesOf = async (blob: Blob | undefined): Promise<number[]> =>
  blob === undefined ? [] : [...new Uint8Array(await blob.arrayBuffer())];

const draftsOf = (writer: {
  mock: { calls: [readonly CustomQuestionDraft[]][] };
}): readonly CustomQuestionDraft[] => writer.mock.calls[0][0];

beforeEach(async () => {
  const store = userStore();
  store.delTable("progress");
  store.setValue("legacyMigrationVersion", 0);
  await removeLegacyDatabase();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe(readLegacySnapshot, () => {
  it("returns empty collections when no legacy source exists", async () => {
    vi.stubGlobal("localStorage", memoryStorage());

    await expect(readLegacySnapshot()).resolves.toEqual({
      progress: { corecte: [], gresite: [] },
      drafts: [],
    });
  });

  it("skips malformed questions and non-string progress entries", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        state: JSON.stringify({
          corecte: ["a-1", 7, null, ""],
          gresite: "nope",
        }),
        "custom-questions": JSON.stringify([
          legacyQuestion("x-custom-1", "x", "a,c", "Intrebare", {
            a: "Da",
            c: "Nu",
          }),
          legacyQuestion("bad-v", "x", 4, "Intrebare", {}),
          legacyQuestion("bad-q", "x", "a", { text: { ro: 7 } }, {}),
          null,
          "not a question",
        ]),
      })
    );

    const snapshot = await readLegacySnapshot();

    expect(snapshot.progress).toEqual({ corecte: ["a-1"], gresite: [] });
    expect(snapshot.drafts).toHaveLength(1);
    expect(snapshot.drafts[0]).toEqual({
      id: "x-custom-1",
      categoria: "x",
      correct: ["a", "c"],
      q: { text: { ro: "Intrebare" } },
      ans: { a: { text: { ro: "Da" } }, c: { text: { ro: "Nu" } } },
    });
  });

  it("carries a legacy id and createdAt onto the draft", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        "custom-questions": JSON.stringify([
          {
            ...legacyQuestion("dan-custom-abc", "dan", "a", "Intrebare", {
              a: "Da",
            }),
            createdAt: 1_700_000_000_000,
          },
        ]),
      })
    );

    const snapshot = await readLegacySnapshot();

    expect(snapshot.drafts).toHaveLength(1);
    expect(snapshot.drafts[0].id).toBe("dan-custom-abc");
    expect(snapshot.drafts[0].createdAt).toBe(1_700_000_000_000);
  });

  it("keeps only the first draft for a duplicate id", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        "custom-questions": JSON.stringify([
          {
            ...legacyQuestion("dup-custom-1", "dan", "a", "First", { a: "Da" }),
            createdAt: 1,
          },
          {
            ...legacyQuestion("dup-custom-1", "dan", "a", "Second", {
              a: "Da",
            }),
            createdAt: 2,
          },
        ]),
      })
    );

    const snapshot = await readLegacySnapshot();

    expect(snapshot.drafts).toHaveLength(1);
    expect(snapshot.drafts[0].id).toBe("dup-custom-1");
    expect(snapshot.drafts[0].createdAt).toBe(1);
    expect(snapshot.drafts[0].q.text).toEqual({ ro: "First" });
  });

  it("leaves questions without an id or createdAt id-less", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        "custom-questions": JSON.stringify([
          { categoria: "x", v: "a", q: "First", ans: { a: "Da" } },
          { categoria: "x", v: "a", q: "Second", ans: { a: "Da" } },
        ]),
      })
    );

    const snapshot = await readLegacySnapshot();

    expect(snapshot.drafts).toHaveLength(2);
    for (const draft of snapshot.drafts) {
      expect(draft.id).toBeUndefined();
      expect(draft.createdAt).toBeUndefined();
    }
  });
});

describe(migrateLegacy, () => {
  it("migrates localStorage progress and both question content shapes", async () => {
    const stored = [
      legacyQuestion("x-custom-1", "x", "a,c", "Intrebare veche", {
        a: "Da",
        c: "Nu",
      }),
      legacyQuestion(
        "y-custom-1",
        "y",
        "b",
        {
          text: { ro: "Intrebare", en: "Question" },
          image: `data:image/png;base64,${PNG}`,
        },
        { b: { text: { ro: "Raspuns" } } }
      ),
    ];
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        state: JSON.stringify({ corecte: ["a-1", "dan-42"], gresite: ["b-2"] }),
        "custom-questions": JSON.stringify(stored),
      })
    );
    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {});

    const result = await migrateLegacy(writer);

    expect(result).toEqual({ migrated: true, questions: 2, answers: 3 });
    expect(writer).toHaveBeenCalledOnce();

    const drafts = draftsOf(writer);
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toEqual({
      id: "x-custom-1",
      categoria: "x",
      correct: ["a", "c"],
      q: { text: { ro: "Intrebare veche" } },
      ans: { a: { text: { ro: "Da" } }, c: { text: { ro: "Nu" } } },
    });
    expect(drafts[1].id).toBe("y-custom-1");
    expect(drafts[1].createdAt).toBeUndefined();
    expect(drafts[1].correct).toEqual(["b"]);
    expect(drafts[1].q.text).toEqual({ ro: "Intrebare", en: "Question" });
    expect(drafts[1].q.image?.type).toBe("image/png");
    expect(drafts[1].q.image?.size ?? 0).toBeGreaterThan(0);

    const store = userStore();
    expect(store.getValue("legacyMigrationVersion")).toBe(
      LEGACY_MIGRATION_VERSION
    );
    expect(store.getRow("progress", "dan-42")).toEqual({
      questionId: "dan-42",
      categoria: "dan",
      verdict: "correct",
      answeredAt: expect.any(Number),
      attempts: 1,
    });
    expect(store.getRow("progress", "b-2")).toMatchObject({
      categoria: "b",
      verdict: "wrong",
      attempts: 1,
    });
    expect(store.getRowCount("progress")).toBe(3);
  });

  it("prefers the legacy IndexedDB record and passes Blob images through", async () => {
    const image = pngBlob([1, 2, 3, 4], "image/webp");
    await seedLegacyDatabase([
      legacyQuestion(
        "z-custom-1",
        "z",
        "a",
        { text: { ro: "Din baza", de: "Aus der Datenbank" }, image },
        { a: { text: { ro: "Da" } } }
      ),
    ]);
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        state: JSON.stringify({ corecte: ["z-custom-1"], gresite: [] }),
        "custom-questions": JSON.stringify([
          legacyQuestion("y-custom-1", "y", "a", "Din storage", { a: "Da" }),
        ]),
      })
    );
    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {});

    const result = await migrateLegacy(writer);

    expect(result).toEqual({ migrated: true, questions: 1, answers: 1 });
    const drafts = draftsOf(writer);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].categoria).toBe("z");
    expect(drafts[0].q.text).toEqual({
      ro: "Din baza",
      de: "Aus der Datenbank",
    });
    expect(drafts[0].q.image?.type).toBe("image/webp");
    await expect(bytesOf(drafts[0].q.image)).resolves.toEqual([1, 2, 3, 4]);
  });

  it("keeps booting when the state value is corrupt", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        state: "{not json",
        "custom-questions": JSON.stringify([
          legacyQuestion("x-custom-1", "x", "a", "Intrebare", { a: "Da" }),
        ]),
      })
    );
    const snapshot = await readLegacySnapshot();
    expect(snapshot.progress).toEqual({ corecte: [], gresite: [] });
    expect(snapshot.drafts).toHaveLength(1);

    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {});
    const result = await migrateLegacy(writer);

    expect(result).toEqual({ migrated: true, questions: 1, answers: 0 });
    expect(userStore().getRowCount("progress")).toBe(0);
    expect(userStore().getValue("legacyMigrationVersion")).toBe(
      LEGACY_MIGRATION_VERSION
    );
  });

  it("migrates localStorage when the legacy database is missing", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        "custom-questions": JSON.stringify([
          legacyQuestion("x-custom-1", "x", "a", "Intrebare", { a: "Da" }),
        ]),
      })
    );
    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {});

    const result = await migrateLegacy(writer);

    expect(result).toEqual({ migrated: true, questions: 1, answers: 0 });
    expect(draftsOf(writer)[0].q.text).toEqual({ ro: "Intrebare" });
  });

  it("migrates localStorage when the legacy database is blocked", async () => {
    const open = vi.fn(() => {
      const request = {
        onblocked: null,
        onerror: null,
        onsuccess: null,
        onupgradeneeded: null,
      } as unknown as IDBOpenDBRequest;
      setTimeout(
        () =>
          request.onblocked?.(new Event("blocked") as IDBVersionChangeEvent),
        0
      );
      return request;
    });
    vi.stubGlobal("indexedDB", { open } as unknown as IDBFactory);
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        "custom-questions": JSON.stringify([
          legacyQuestion("x-custom-1", "x", "a", "Intrebare", { a: "Da" }),
        ]),
      })
    );
    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {});

    const result = await migrateLegacy(writer);

    expect(open).toHaveBeenCalledWith(LEGACY_DB_NAME);
    expect(result).toEqual({ migrated: true, questions: 1, answers: 0 });
    expect(draftsOf(writer)).toHaveLength(1);
  });

  it("performs no writes on a second run", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        state: JSON.stringify({ corecte: ["a-1"], gresite: ["a-2"] }),
        "custom-questions": JSON.stringify([
          legacyQuestion("x-custom-1", "x", "a", "Intrebare", { a: "Da" }),
        ]),
      })
    );
    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {});
    await migrateLegacy(writer);

    const store = userStore();
    const progressWrites = vi.fn();
    const valueWrites = vi.fn();
    const progressWriteListener = store.addTableListener(
      "progress",
      progressWrites
    );
    const valueWriteListener = store.addValueListener(
      "legacyMigrationVersion",
      valueWrites
    );
    const before = store.getContent();

    const second = await migrateLegacy(writer);

    expect(second).toEqual({ migrated: false, questions: 0, answers: 0 });
    expect(writer).toHaveBeenCalledOnce();
    expect(progressWrites).not.toHaveBeenCalled();
    expect(valueWrites).not.toHaveBeenCalled();
    expect(store.getContent()).toEqual(before);

    store.delListener(progressWriteListener);
    store.delListener(valueWriteListener);
  });

  it("does not overwrite progress rows that already exist", async () => {
    const store = userStore();
    const existing = {
      questionId: "a-1",
      categoria: "a",
      verdict: "wrong",
      answeredAt: 111,
      attempts: 5,
    };
    store.setRow("progress", "a-1", existing);
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        state: JSON.stringify({ corecte: ["a-1", "a-2"], gresite: [] }),
      })
    );
    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {});

    const result = await migrateLegacy(writer);

    expect(result.answers).toBe(1);
    expect(store.getRow("progress", "a-1")).toEqual(existing);
    expect(store.getRow("progress", "a-2")).toMatchObject({
      verdict: "correct",
      attempts: 1,
    });
  });

  it("leaves the legacy keys and the old database untouched", async () => {
    const stored = JSON.stringify([
      legacyQuestion("y-custom-1", "y", "a", "Din storage", { a: "Da" }),
    ]);
    const state = JSON.stringify({ corecte: ["y-custom-1"], gresite: [] });
    const storage = memoryStorage({ state, "custom-questions": stored });
    vi.stubGlobal("localStorage", storage);
    const image = pngBlob([9, 8, 7], "image/png");
    await seedLegacyDatabase([
      legacyQuestion(
        "z-custom-1",
        "z",
        "a",
        { text: { ro: "Din IDB" }, image },
        { a: { text: { ro: "Da" } } }
      ),
    ]);

    await migrateLegacy(
      vi.fn<(drafts: readonly CustomQuestionDraft[]) => Promise<void>>(
        async () => {}
      )
    );

    expect(storage.getItem("state")).toBe(state);
    expect(storage.getItem("custom-questions")).toBe(stored);

    const saved = (await readLegacyDatabase()) as {
      id: string;
      q: { image: Blob };
    }[];
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe("z-custom-1");
    expect(saved[0].q.image.type).toBe("image/png");
    await expect(bytesOf(saved[0].q.image)).resolves.toEqual([9, 8, 7]);
  });

  it("does not mark the migration complete when the writer fails", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        state: JSON.stringify({ corecte: ["a-1"], gresite: [] }),
        "custom-questions": JSON.stringify([
          legacyQuestion("x-custom-1", "x", "a", "Intrebare", { a: "Da" }),
        ]),
      })
    );
    const writer = vi.fn<
      (drafts: readonly CustomQuestionDraft[]) => Promise<void>
    >(async () => {
      throw new Error("writer failed");
    });

    await expect(migrateLegacy(writer)).rejects.toThrow("writer failed");
    expect(userStore().getValue("legacyMigrationVersion")).toBe(0);
  });
});
