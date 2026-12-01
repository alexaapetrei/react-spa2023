import "fake-indexeddb/auto";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

import { normalizeSearchText } from "./corpus/search-text.ts";
import {
  addCustomQuestion,
  addCustomQuestions,
  customQuestionsSnapshot,
  removeCustomQuestion,
  searchCustom,
  updateCustomQuestion,
  useCustomQuestions,
} from "./custom-questions.ts";
import type { StoredCustomQuestion } from "./custom-questions.ts";
import { customContentRowId } from "./keys.ts";
import { hasMedia, mediaStore } from "./media.ts";
import { createStorePersistence } from "./persist.ts";
import { recordAnswer } from "./progress.ts";
import { createUserStore, userStore } from "./store.ts";
import { LANGUAGES } from "./types.ts";
import type { CustomQuestionDraft } from "./types.ts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const nodeBuffer = (await vi.importActual("node:buffer")) as {
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
};

const pngBlob = (): Blob =>
  new nodeBuffer.Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], {
    type: "image/png",
  });

const baseDraft = (
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: { text: { ro: "Întrebare" } },
  ans: {
    a: { text: { ro: "Răspuns A" } },
    b: { text: { ro: "Răspuns B" } },
  },
  ...overrides,
});

const quizText = (
  question: StoredCustomQuestion,
  lang: "ro" | "en" | "de" | "hu"
): string => (question.content[lang]?.q.text ?? "").trim();

beforeEach(async () => {
  await mediaStore.sweep([]);
  const global = userStore();
  global.delTable("customQuestions");
  global.delTable("customContent");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("custom questions", () => {
  it("round-trips a created question across a store reopen", async () => {
    const dbName = `urssur-custom-questions-reopen-${Math.random().toString(36).slice(2)}`;
    const store = createUserStore();
    const persistence = createStorePersistence(store, dbName);
    await persistence.ready;

    const created = await addCustomQuestion(
      baseDraft({ q: { text: { ro: "Întrebare", en: "Question" } } }),
      store
    );
    const before = customQuestionsSnapshot(store);

    expect(before).toHaveLength(1);
    expect(before[0]).toEqual(created);
    expect(quizText(before[0], "ro")).toBe("Întrebare");
    expect(quizText(before[0], "en")).toBe("Question");

    await persistence.destroy();

    const reopened = createUserStore();
    const second = createStorePersistence(reopened, dbName);
    await second.ready;

    const after = customQuestionsSnapshot(reopened);

    expect(after).toEqual(before);
    expect(after[0]?.id).toBe(created.id);
    expect(after[0]?.content.ro?.ans.b.text).toBe("Răspuns B");

    await second.destroy();
  });

  it("stores all four languages independently in one content row each", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(
      baseDraft({
        q: {
          text: { ro: "Întrebare", en: "Question", de: "Frage", hu: "Kérdés" },
        },
        ans: {
          a: {
            text: {
              ro: "Răspuns A",
              en: "Answer A",
              de: "Antwort A",
              hu: "Válasz A",
            },
          },
          b: {
            text: {
              ro: "Răspuns B",
              en: "Answer B",
              de: "Antwort B",
              hu: "Válasz B",
            },
          },
        },
      }),
      store
    );

    const [stored] = customQuestionsSnapshot(store);

    for (const lang of LANGUAGES) {
      expect(
        store.hasRow("customContent", customContentRowId(created.id, lang)),
        lang
      ).toBe(true);
      expect(stored.content[lang]?.ans.a.text, lang).toBe(
        { ro: "Răspuns A", en: "Answer A", de: "Antwort A", hu: "Válasz A" }[
          lang
        ]
      );
    }

    expect(
      store.getRow("customContent", customContentRowId(created.id, "de"))
    ).toMatchObject({
      questionId: created.id,
      lang: "de",
      text: "Frage",
      imageId: null,
    });
    expect(stored.content.en?.q.text).toBe("Question");
    expect(stored.content.hu?.q.text).toBe("Kérdés");
  });

  it("gives every question a distinct id in a batch", async () => {
    const store = createUserStore();
    const created = await addCustomQuestions(
      [baseDraft(), baseDraft(), baseDraft({ categoria: "b" })],
      store
    );

    expect(new Set(created.map((question) => question.id)).size).toBe(3);
    expect(created.map((question) => question.categoria)).toEqual([
      "a",
      "a",
      "b",
    ]);
    expect(customQuestionsSnapshot(store)).toHaveLength(3);
  });

  it("persists an explicit id and createdAt", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(
      baseDraft({ id: "a-custom-pinned", createdAt: 1_700_000_000_000 }),
      store
    );

    expect(created).toMatchObject({
      id: "a-custom-pinned",
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
    });
    expect(store.getRow("customQuestions", "a-custom-pinned")).toMatchObject({
      categoria: "a",
      correct: "a",
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
    });
    for (const lang of LANGUAGES) {
      expect(
        store.hasRow(
          "customContent",
          customContentRowId("a-custom-pinned", lang)
        )
      ).toBe(true);
    }
    expect(customQuestionsSnapshot(store)[0]).toEqual(created);
  });

  it("keeps an explicit id across a store reopen", async () => {
    const dbName = `urssur-custom-questions-pinned-${Math.random().toString(36).slice(2)}`;
    const store = createUserStore();
    const persistence = createStorePersistence(store, dbName);
    await persistence.ready;

    await addCustomQuestion(
      baseDraft({ id: "a-custom-kept", createdAt: 1_650_000_000_000 }),
      store
    );
    await persistence.destroy();

    const reopened = createUserStore();
    const second = createStorePersistence(reopened, dbName);
    await second.ready;

    expect(customQuestionsSnapshot(reopened)[0]).toMatchObject({
      id: "a-custom-kept",
      categoria: "a",
      createdAt: 1_650_000_000_000,
    });
    expect(
      reopened.hasRow(
        "customContent",
        customContentRowId("a-custom-kept", "ro")
      )
    ).toBe(true);

    await second.destroy();
  });

  it("rejects a batch whose explicit id already exists", async () => {
    const store = createUserStore();
    const existing = await addCustomQuestion(baseDraft(), store);
    const before = customQuestionsSnapshot(store);
    const beforeContent = store.getTable("customContent");

    await expect(
      addCustomQuestions(
        [
          baseDraft({ categoria: "b", id: "b-custom-new" }),
          baseDraft({ categoria: "c", id: existing.id }),
        ],
        store
      )
    ).rejects.toThrow(/already exists/);

    expect(customQuestionsSnapshot(store)).toEqual(before);
    expect(store.getRowCount("customContent")).toBe(LANGUAGES.length);
    expect(store.getTable("customContent")).toEqual(beforeContent);
    expect(store.hasRow("customQuestions", "b-custom-new")).toBe(false);

    await expect(
      addCustomQuestions(
        [
          baseDraft({ id: "a-custom-duplicate" }),
          baseDraft({ id: "a-custom-duplicate" }),
        ],
        store
      )
    ).rejects.toThrow(/more than once/);
    expect(customQuestionsSnapshot(store)).toEqual(before);
  });

  it("generates ids when drafts omit or blank their id", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(baseDraft(), store);
    const blank = await addCustomQuestion(baseDraft({ id: "" }), store);
    const stamped = await addCustomQuestion(
      baseDraft({ id: "", createdAt: 1_600_000_000_000 }),
      store
    );

    expect(created.id).toMatch(/^a-custom-[0-9a-z]+-0-[0-9a-z]+$/);
    expect(blank.id).toMatch(/^a-custom-[0-9a-z]+-0-[0-9a-z]+$/);
    expect(blank.id).not.toBe("a-custom-");
    expect(stamped.createdAt).toBe(1_600_000_000_000);
    expect(stamped.id).toMatch(/^a-custom-[0-9a-z]+-0-[0-9a-z]+$/);
  });

  it("re-keys the id and progress rows when an edit changes the category", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(baseDraft(), store);
    recordAnswer(created.id, true, store);
    recordAnswer(created.id, true, store);
    const progress = store.getRow("progress", created.id);

    const updated = await updateCustomQuestion(
      created.id,
      baseDraft({ categoria: "b" }),
      store
    );

    expect(updated).toBeDefined();
    const nextId = updated!.id;
    expect(nextId).not.toBe(created.id);
    expect(nextId.startsWith("b-custom-")).toBe(true);
    expect(store.hasRow("customQuestions", created.id)).toBe(false);
    expect(store.hasRow("progress", created.id)).toBe(false);
    for (const lang of LANGUAGES) {
      expect(
        store.hasRow("customContent", customContentRowId(created.id, lang)),
        lang
      ).toBe(false);
      expect(
        store.hasRow("customContent", customContentRowId(nextId, lang)),
        lang
      ).toBe(true);
    }
    expect(store.getRow("progress", nextId)).toEqual({
      questionId: nextId,
      categoria: "b",
      verdict: "correct",
      answeredAt: progress.answeredAt,
      attempts: 2,
    });
    expect(
      customQuestionsSnapshot(store).map((question) => question.id)
    ).toEqual([nextId]);
    expect(updated!.createdAt).toBe(created.createdAt);
  });

  it("keeps the id and progress when the category is unchanged", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(baseDraft(), store);
    recordAnswer(created.id, false, store);

    const updated = await updateCustomQuestion(
      created.id,
      baseDraft({ q: { text: { ro: "Altă întrebare" } } }),
      store
    );

    expect(updated?.id).toBe(created.id);
    expect(store.getCell("customQuestions", created.id, "createdAt")).toBe(
      created.createdAt
    );
    expect(customQuestionsSnapshot(store)[0]?.content.ro?.q.text).toBe(
      "Altă întrebare"
    );
    expect(store.getRow("progress", created.id)).toMatchObject({
      verdict: "wrong",
      attempts: 1,
    });
  });

  it("removes the question and its content rows but leaves media for the sweep", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(
      baseDraft({ q: { text: { ro: "Cu imagine" }, image: pngBlob() } }),
      store
    );
    const imageId = created.content.ro?.q.imageId;

    expect(imageId).toBeDefined();
    await expect(hasMedia(imageId!)).resolves.toBe(true);

    await removeCustomQuestion(created.id, store);

    expect(store.hasRow("customQuestions", created.id)).toBe(false);
    for (const lang of LANGUAGES) {
      expect(
        store.hasRow("customContent", customContentRowId(created.id, lang)),
        lang
      ).toBe(false);
    }
    await expect(hasMedia(imageId!)).resolves.toBe(true);
    expect(customQuestionsSnapshot(store)).toEqual([]);
  });

  it("rejects invalid drafts without writing any row", async () => {
    const store = createUserStore();
    const cases: [string, CustomQuestionDraft][] = [
      ["blank category", baseDraft({ categoria: "  " })],
      ["one answer", baseDraft({ ans: { a: { text: { ro: "A" } } } })],
      [
        "twenty-one answers",
        baseDraft({
          ans: Object.fromEntries(
            Array.from({ length: 21 }, (_, index) => [
              String.fromCharCode(97 + index),
              { text: { ro: `A${index}` } },
            ])
          ),
        }),
      ],
      ["no correct answer", baseDraft({ correct: [] })],
      ["unknown correct answer", baseDraft({ correct: ["a", "z"] })],
      ["empty question", baseDraft({ q: { text: {} } })],
      [
        "empty answer",
        baseDraft({ ans: { a: { text: { ro: "A" } }, b: { text: {} } } }),
      ],
      [
        "non-string text",
        baseDraft({
          q: { text: { ro: 42 } } as unknown as CustomQuestionDraft["q"],
        }),
      ],
    ];

    for (const [label, draft] of cases) {
      await expect(addCustomQuestion(draft, store), label).rejects.toThrow();
      expect(store.getRowCount("customQuestions"), label).toBe(0);
      expect(store.getRowCount("customContent"), label).toBe(0);
    }
  });

  it("leaves an existing question untouched when an edit is rejected", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(baseDraft(), store);

    await expect(
      updateCustomQuestion(created.id, baseDraft({ q: { text: {} } }), store)
    ).rejects.toThrow();

    expect(customQuestionsSnapshot(store)).toEqual([created]);
    expect(store.getRowCount("customContent")).toBe(LANGUAGES.length);
  });

  it("returns undefined when updating a missing question", async () => {
    const store = createUserStore();

    await expect(
      updateCustomQuestion("missing", baseDraft(), store)
    ).resolves.toBeUndefined();
    expect(store.getRowCount("customQuestions")).toBe(0);
  });

  it("keeps a stable snapshot across unrelated store changes", async () => {
    const store = createUserStore();
    await addCustomQuestion(baseDraft(), store);
    const initial = customQuestionsSnapshot(store);

    store.setValue("lang", "de");
    store.setRow("progress", "a-1", {
      questionId: "a-1",
      categoria: "a",
      verdict: "correct",
      answeredAt: 1,
      attempts: 1,
    });
    store.setRow("media", "image", {
      mime: "image/png",
      bytes: 1,
      width: 1,
      height: 1,
      createdAt: 1,
    });

    expect(customQuestionsSnapshot(store)).toBe(initial);

    const second = await addCustomQuestion(
      baseDraft({ categoria: "b" }),
      store
    );
    const afterAdd = customQuestionsSnapshot(store);

    expect(afterAdd).not.toBe(initial);
    expect(afterAdd).toHaveLength(2);
    expect(customQuestionsSnapshot(store)).toBe(afterAdd);

    await updateCustomQuestion(second.id, baseDraft({ categoria: "b" }), store);

    expect(customQuestionsSnapshot(store)).not.toBe(afterAdd);
    expect(customQuestionsSnapshot(store)).toBe(customQuestionsSnapshot(store));
  });
});

describe(useCustomQuestions, () => {
  it("keeps a stable snapshot until the custom tables change", async () => {
    const store = createUserStore();
    await addCustomQuestion(baseDraft(), store);

    const snapshots: (readonly StoredCustomQuestion[])[] = [];

    function Probe(): null {
      snapshots.push(useCustomQuestions(store));
      return null;
    }

    const root = createRoot(document.createElement("div"));

    act(() => root.render(createElement(Probe)));
    const initial = snapshots.at(-1)!;

    act(() => {
      store.setValue("lang", "de");
    });
    act(() => root.render(createElement(Probe)));

    expect(snapshots.at(-1)).toBe(initial);

    await act(async () => {
      await addCustomQuestion(baseDraft({ categoria: "b" }), store);
    });

    const updated = snapshots.at(-1)!;
    expect(updated).not.toBe(initial);
    expect(updated).toHaveLength(2);

    act(() => root.unmount());
  });
});

describe(searchCustom, () => {
  const seedTranslated = async (): Promise<StoredCustomQuestion> => {
    userStore().setValue("lang", "ro");
    return addCustomQuestion(
      {
        categoria: "a",
        correct: ["a"],
        q: {
          text: {
            ro: "Întrebare despre animale",
            en: "Question about animals",
          },
        },
        ans: {
          a: { text: { ro: "Răspuns", en: "Answer" } },
          b: { text: { ro: "Alt răspuns", en: "Another answer" } },
        },
      },
      userStore()
    );
  };

  it("matches content rows in the active language only", async () => {
    const created = await seedTranslated();

    expect(searchCustom("animale")).toEqual([
      {
        id: created.id,
        categoria: "a",
        text: "Întrebare despre animale",
        lang: "ro",
        source: "custom",
        position: expect.any(Number),
      },
    ]);
    expect(searchCustom("animale", "en")).toEqual([]);
    expect(searchCustom("animals", "en")).toEqual([
      {
        id: created.id,
        categoria: "a",
        text: "Question about animals",
        lang: "en",
        source: "custom",
        position: expect.any(Number),
      },
    ]);
  });

  it("folds diacritics on both the query and the stored search text", async () => {
    const created = await seedTranslated();

    expect(searchCustom("intrebare").map((result) => result.id)).toEqual([
      created.id,
    ]);
    expect(searchCustom("ÎNTREBARE").map((result) => result.id)).toEqual([
      created.id,
    ]);
    expect(searchCustom("raspuns").map((result) => result.id)).toEqual([
      created.id,
    ]);
  });

  it("returns nothing for empty or whitespace-only queries", () => {
    expect(searchCustom("")).toEqual([]);
    expect(searchCustom("   ")).toEqual([]);
  });

  it("caps results at the limit", async () => {
    userStore().setValue("lang", "ro");
    await addCustomQuestions(
      [
        baseDraft({ q: { text: { ro: "Animal unu" } } }),
        baseDraft({ q: { text: { ro: "Animal doi" } } }),
        baseDraft({ q: { text: { ro: "Animal trei" } } }),
      ],
      userStore()
    );

    expect(searchCustom("animal", "ro")).toHaveLength(3);
    expect(searchCustom("animal", "ro", 2)).toHaveLength(2);
    expect(searchCustom("animal", "ro", 0)).toEqual([]);
    expect(searchCustom("animal", "ro", -5)).toEqual([]);
  });

  it("skips content rows whose question metadata is gone", async () => {
    userStore().setValue("lang", "ro");
    const created = await addCustomQuestion(
      baseDraft({ q: { text: { ro: "Animal real" } } }),
      userStore()
    );
    userStore().setRow("customContent", customContentRowId("ghost", "ro"), {
      questionId: "ghost",
      lang: "ro",
      text: "Animal fantomă",
      answers: {},
      search: normalizeSearchText("Animal fantomă"),
      imageId: null,
    });

    expect(searchCustom("animal", "ro").map((result) => result.id)).toEqual([
      created.id,
    ]);
  });
});
