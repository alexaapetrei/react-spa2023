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

interface PromiseWithResolvers<Value> {
  promise: Promise<Value>;
  resolve: (value: Value | PromiseLike<Value>) => void;
  reject: (reason?: unknown) => void;
}

declare global {
  interface PromiseConstructor {
    withResolvers: <Value>() => PromiseWithResolvers<Value>;
  }
}

const LEGACY_DB_NAME = "urssur-custom-questions";
const LEGACY_STORE_NAME = "records";
const LEGACY_QUESTIONS_KEY = "custom-questions";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const nodeBuffer = await vi.importActual<{
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
}>("node:buffer");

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

interface LegacyContentFixture {
  text: Record<string, string | number>;
  image?: string | Blob;
}

interface LegacyQuestionFixture {
  id: string;
  categoria: string;
  v: string | number;
  q: string | LegacyContentFixture;
  ans: Record<string, string | LegacyContentFixture>;
  createdAt?: number;
}

interface StoredLegacyQuestion {
  id: string;
  q: { text: Record<string, string>; image: Blob };
}

const isStoredLegacyQuestions = (
  input: unknown
): input is StoredLegacyQuestion[] => Array.isArray(input);

const legacyQuestion = (
  id: string,
  categoria: string,
  v: string | number,
  q: string | LegacyContentFixture,
  ans: Record<string, string | LegacyContentFixture>
): LegacyQuestionFixture => ({ id, categoria, v, q, ans });

const removeLegacyDatabase = async (): Promise<void> => {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  const request = indexedDB.deleteDatabase(LEGACY_DB_NAME);
  request.addEventListener("success", () => {
    resolve(undefined);
  });
  request.addEventListener("error", () => {
    reject(request.error);
  });
  request.addEventListener("blocked", () => {
    resolve(undefined);
  });
  await promise;
};

const seedLegacyDatabase = async (questions: unknown[]): Promise<void> => {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  const request = indexedDB.open(LEGACY_DB_NAME, 1);
  request.addEventListener("upgradeneeded", () => {
    if (!request.result.objectStoreNames.contains(LEGACY_STORE_NAME)) {
      request.result.createObjectStore(LEGACY_STORE_NAME);
    }
  });
  request.addEventListener("error", () => {
    reject(request.error);
  });
  request.addEventListener("success", () => {
    const database = request.result;
    const transaction = database.transaction(LEGACY_STORE_NAME, "readwrite");
    transaction
      .objectStore(LEGACY_STORE_NAME)
      .put(questions, LEGACY_QUESTIONS_KEY);
    transaction.addEventListener("complete", () => {
      database.close();
      resolve(undefined);
    });
    transaction.addEventListener("error", () => {
      database.close();
      reject(transaction.error);
    });
  });
  await promise;
};

const readLegacyDatabase = async (): Promise<
  StoredLegacyQuestion[] | undefined
> => {
  const { promise, resolve, reject } = Promise.withResolvers<
    StoredLegacyQuestion[] | undefined
  >();
  const request = indexedDB.open(LEGACY_DB_NAME);
  request.addEventListener("error", () => {
    reject(request.error);
  });
  request.addEventListener("success", () => {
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
    let value: StoredLegacyQuestion[] | undefined;
    get.addEventListener("success", () => {
      const result: unknown = get.result;
      value = isStoredLegacyQuestions(result) ? result : undefined;
    });
    transaction.addEventListener("complete", () => {
      database.close();
      resolve(value);
    });
    transaction.addEventListener("error", () => {
      database.close();
      reject(transaction.error);
    });
  });
  return await promise;
};

const bytesOf = async (blob: Blob | undefined): Promise<number[]> =>
  blob === undefined ? [] : [...new Uint8Array(await blob.arrayBuffer())];

const draftsOf = (writer: {
  mock: { calls: [readonly CustomQuestionDraft[]][] };
}): readonly CustomQuestionDraft[] => writer.mock.calls[0][0];

interface FakeOpenRequest {
  onblocked: ((event: Event) => void) | null;
  onerror: (() => void) | null;
  onsuccess: (() => void) | null;
  onupgradeneeded: (() => void) | null;
}

const anyNumber = (): unknown => expect.any(Number);

describe("legacy migration", () => {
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

      await expect(readLegacySnapshot()).resolves.toStrictEqual({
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

      expect(snapshot.progress).toStrictEqual({
        corecte: ["a-1"],
        gresite: [],
      });
      expect(snapshot.drafts).toHaveLength(1);
      expect(snapshot.drafts[0]).toStrictEqual({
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
              ...legacyQuestion("dup-custom-1", "dan", "a", "First", {
                a: "Da",
              }),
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
      expect(snapshot.drafts[0].q.text).toStrictEqual({ ro: "First" });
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
          state: JSON.stringify({
            corecte: ["a-1", "dan-42"],
            gresite: ["b-2"],
          }),
          "custom-questions": JSON.stringify(stored),
        })
      );
      const writer = vi.fn<
        (drafts: readonly CustomQuestionDraft[]) => Promise<void>
      >(async () => {});

      const result = await migrateLegacy(writer, userStore());

      const drafts = draftsOf(writer);
      const store = userStore();

      expect(drafts[0]).toStrictEqual({
        id: "x-custom-1",
        categoria: "x",
        correct: ["a", "c"],
        q: { text: { ro: "Intrebare veche" } },
        ans: { a: { text: { ro: "Da" } }, c: { text: { ro: "Nu" } } },
      });
      expect({
        result,
        writerCalls: writer.mock.calls.length,
        draftCount: drafts.length,
        second: {
          id: drafts[1].id,
          createdAt: drafts[1].createdAt,
          correct: drafts[1].correct,
          text: drafts[1].q.text,
          imageType: drafts[1].q.image?.type,
          hasImage: (drafts[1].q.image?.size ?? 0) > 0,
        },
        version: store.getValue("legacyMigrationVersion"),
        dan42: { ...store.getRow("progress", "dan-42") },
        b2: { ...store.getRow("progress", "b-2") },
        progressCount: store.getRowCount("progress"),
      }).toStrictEqual({
        result: { migrated: true, questions: 2, answers: 3 },
        writerCalls: 1,
        draftCount: 2,
        second: {
          id: "y-custom-1",
          createdAt: undefined,
          correct: ["b"],
          text: { ro: "Intrebare", en: "Question" },
          imageType: "image/png",
          hasImage: true,
        },
        version: LEGACY_MIGRATION_VERSION,
        dan42: {
          questionId: "dan-42",
          categoria: "dan",
          verdict: "correct",
          answeredAt: anyNumber(),
          attempts: 1,
        },
        b2: {
          questionId: "b-2",
          categoria: "b",
          verdict: "wrong",
          answeredAt: anyNumber(),
          attempts: 1,
        },
        progressCount: 3,
      });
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
            legacyQuestion("y-custom-1", "y", "a", "Din storage", {
              a: "Da",
            }),
          ]),
        })
      );
      const writer = vi.fn<
        (drafts: readonly CustomQuestionDraft[]) => Promise<void>
      >(async () => {});

      const result = await migrateLegacy(writer, userStore());
      const drafts = draftsOf(writer);

      expect({
        result,
        count: drafts.length,
        categoria: drafts[0].categoria,
        text: drafts[0].q.text,
        imageType: drafts[0].q.image?.type,
        imageBytes: await bytesOf(drafts[0].q.image),
      }).toStrictEqual({
        result: { migrated: true, questions: 1, answers: 1 },
        count: 1,
        categoria: "z",
        text: { ro: "Din baza", de: "Aus der Datenbank" },
        imageType: "image/webp",
        imageBytes: [1, 2, 3, 4],
      });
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
      expect(snapshot.progress).toStrictEqual({ corecte: [], gresite: [] });
      expect(snapshot.drafts).toHaveLength(1);

      const writer = vi.fn<
        (drafts: readonly CustomQuestionDraft[]) => Promise<void>
      >(async () => {});
      const result = await migrateLegacy(writer, userStore());

      expect(result).toStrictEqual({
        migrated: true,
        questions: 1,
        answers: 0,
      });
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

      const result = await migrateLegacy(writer, userStore());

      expect(result).toStrictEqual({
        migrated: true,
        questions: 1,
        answers: 0,
      });
      expect(draftsOf(writer)[0].q.text).toStrictEqual({ ro: "Intrebare" });
    });

    it("migrates localStorage when the legacy database is blocked", async () => {
      const open = vi.fn<() => FakeOpenRequest>(() => {
        const request: FakeOpenRequest = {
          onblocked: null,
          onerror: null,
          onsuccess: null,
          onupgradeneeded: null,
        };
        setTimeout(() => {
          request.onblocked?.(new Event("blocked"));
        }, 0);
        return request;
      });
      vi.stubGlobal("indexedDB", { open });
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

      const result = await migrateLegacy(writer, userStore());

      expect(open).toHaveBeenCalledWith(LEGACY_DB_NAME);
      expect(result).toStrictEqual({
        migrated: true,
        questions: 1,
        answers: 0,
      });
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
      await migrateLegacy(writer, userStore());

      const store = userStore();
      const progressWrites = vi.fn<() => void>();
      const valueWrites = vi.fn<() => void>();
      const progressWriteListener = store.addTableListener(
        "progress",
        progressWrites
      );
      const valueWriteListener = store.addValueListener(
        "legacyMigrationVersion",
        valueWrites
      );
      const before = store.getContent();

      const second = await migrateLegacy(writer, userStore());

      expect(second).toStrictEqual({
        migrated: false,
        questions: 0,
        answers: 0,
      });
      expect(writer).toHaveBeenCalledOnce();
      expect(progressWrites).not.toHaveBeenCalled();
      expect(valueWrites).not.toHaveBeenCalled();
      expect(store.getContent()).toStrictEqual(before);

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

      const result = await migrateLegacy(writer, userStore());

      expect(result.answers).toBe(1);
      expect({ ...store.getRow("progress", "a-1") }).toStrictEqual(existing);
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
        ),
        userStore()
      );

      const saved = (await readLegacyDatabase()) ?? [];

      expect({
        state: storage.getItem("state"),
        questions: storage.getItem("custom-questions"),
        savedCount: saved.length,
        saved: saved.map((entry) => ({
          id: entry.id,
          imageType: entry.q.image.type,
        })),
        imageBytes: await bytesOf(saved[0].q.image),
      }).toStrictEqual({
        state,
        questions: stored,
        savedCount: 1,
        saved: [{ id: "z-custom-1", imageType: "image/png" }],
        imageBytes: [9, 8, 7],
      });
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
        await Promise.resolve();
        throw new Error("writer failed");
      });

      await expect(migrateLegacy(writer, userStore())).rejects.toThrow(
        "writer failed"
      );
      expect(userStore().getValue("legacyMigrationVersion")).toBe(0);
    });
  });
});
