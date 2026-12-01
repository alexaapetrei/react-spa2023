import "fake-indexeddb/auto";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  addCustomQuestion,
  addCustomQuestions,
  customQuestionsSnapshot,
  removeCustomQuestion,
  updateCustomQuestion,
  useCustomQuestions,
} from "./custom-questions.ts";
import type { StoredCustomQuestion } from "./custom-questions.ts";
import { customContentRowId } from "./keys.ts";
import { hasMedia, mediaStore } from "./media.ts";
import { createStorePersistence } from "./persist.ts";
import { recordAnswer } from "./progress.ts";
import { createUserStore } from "./store.ts";
import { LANGUAGES } from "./types.ts";
import type { CustomQuestionDraft } from "./types.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const nodeBuffer = (await vi.importActual("node:buffer")) as {
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
};

const pngBlob = (): Blob =>
  new nodeBuffer.Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], {
    type: "image/png",
  });

const baseDraft = (overrides: Partial<CustomQuestionDraft> = {}): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: { text: { ro: "Întrebare" } },
  ans: {
    a: { text: { ro: "Răspuns A" } },
    b: { text: { ro: "Răspuns B" } },
  },
  ...overrides,
});

const quizText = (question: StoredCustomQuestion, lang: "ro" | "en" | "de" | "hu"): string =>
  (question.content[lang]?.q.text ?? "").trim();

beforeEach(async () => {
  await mediaStore.sweep([]);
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
      store,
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
        q: { text: { ro: "Întrebare", en: "Question", de: "Frage", hu: "Kérdés" } },
        ans: {
          a: { text: { ro: "Răspuns A", en: "Answer A", de: "Antwort A", hu: "Válasz A" } },
          b: { text: { ro: "Răspuns B", en: "Answer B", de: "Antwort B", hu: "Válasz B" } },
        },
      }),
      store,
    );

    const [stored] = customQuestionsSnapshot(store);

    for (const lang of LANGUAGES) {
      expect(store.hasRow("customContent", customContentRowId(created.id, lang)), lang).toBe(true);
      expect(stored.content[lang]?.ans.a.text, lang).toBe(
        { ro: "Răspuns A", en: "Answer A", de: "Antwort A", hu: "Válasz A" }[lang],
      );
    }

    expect(store.getRow("customContent", customContentRowId(created.id, "de"))).toMatchObject({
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
      store,
    );

    expect(new Set(created.map((question) => question.id)).size).toBe(3);
    expect(created.map((question) => question.categoria)).toEqual(["a", "a", "b"]);
    expect(customQuestionsSnapshot(store)).toHaveLength(3);
  });

  it("re-keys the id and progress rows when an edit changes the category", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(baseDraft(), store);
    recordAnswer(created.id, true, store);
    recordAnswer(created.id, true, store);
    const progress = store.getRow("progress", created.id);

    const updated = await updateCustomQuestion(created.id, baseDraft({ categoria: "b" }), store);

    expect(updated).toBeDefined();
    const nextId = updated!.id;
    expect(nextId).not.toBe(created.id);
    expect(nextId.startsWith("b-custom-")).toBe(true);
    expect(store.hasRow("customQuestions", created.id)).toBe(false);
    expect(store.hasRow("progress", created.id)).toBe(false);
    for (const lang of LANGUAGES) {
      expect(store.hasRow("customContent", customContentRowId(created.id, lang)), lang).toBe(false);
      expect(store.hasRow("customContent", customContentRowId(nextId, lang)), lang).toBe(true);
    }
    expect(store.getRow("progress", nextId)).toEqual({
      questionId: nextId,
      categoria: "b",
      verdict: "correct",
      answeredAt: progress.answeredAt,
      attempts: 2,
    });
    expect(customQuestionsSnapshot(store).map((question) => question.id)).toEqual([nextId]);
    expect(updated!.createdAt).toBe(created.createdAt);
  });

  it("keeps the id and progress when the category is unchanged", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(baseDraft(), store);
    recordAnswer(created.id, false, store);

    const updated = await updateCustomQuestion(
      created.id,
      baseDraft({ q: { text: { ro: "Altă întrebare" } } }),
      store,
    );

    expect(updated?.id).toBe(created.id);
    expect(store.getCell("customQuestions", created.id, "createdAt")).toBe(created.createdAt);
    expect(customQuestionsSnapshot(store)[0]?.content.ro?.q.text).toBe("Altă întrebare");
    expect(store.getRow("progress", created.id)).toMatchObject({
      verdict: "wrong",
      attempts: 1,
    });
  });

  it("removes the question and its content rows but leaves media for the sweep", async () => {
    const store = createUserStore();
    const created = await addCustomQuestion(
      baseDraft({ q: { text: { ro: "Cu imagine" }, image: pngBlob() } }),
      store,
    );
    const imageId = created.content.ro?.q.imageId;

    expect(imageId).toBeDefined();
    expect(await hasMedia(imageId!)).toBe(true);

    await removeCustomQuestion(created.id, store);

    expect(store.hasRow("customQuestions", created.id)).toBe(false);
    for (const lang of LANGUAGES) {
      expect(store.hasRow("customContent", customContentRowId(created.id, lang)), lang).toBe(false);
    }
    expect(await hasMedia(imageId!)).toBe(true);
    expect(customQuestionsSnapshot(store)).toEqual([]);
  });

  it("rejects invalid drafts without writing any row", async () => {
    const store = createUserStore();
    const cases: Array<[string, CustomQuestionDraft]> = [
      ["blank category", baseDraft({ categoria: "  " })],
      ["one answer", baseDraft({ ans: { a: { text: { ro: "A" } } } })],
      [
        "twenty-one answers",
        baseDraft({
          ans: Object.fromEntries(
            Array.from({ length: 21 }, (_, index) => [
              String.fromCharCode(97 + index),
              { text: { ro: `A${index}` } },
            ]),
          ),
        }),
      ],
      ["no correct answer", baseDraft({ correct: [] })],
      ["unknown correct answer", baseDraft({ correct: ["a", "z"] })],
      ["empty question", baseDraft({ q: { text: {} } })],
      ["empty answer", baseDraft({ ans: { a: { text: { ro: "A" } }, b: { text: {} } } })],
      [
        "non-string text",
        baseDraft({ q: { text: { ro: 42 } } as unknown as CustomQuestionDraft["q"] }),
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
      updateCustomQuestion(created.id, baseDraft({ q: { text: {} } }), store),
    ).rejects.toThrow();

    expect(customQuestionsSnapshot(store)).toEqual([created]);
    expect(store.getRowCount("customContent")).toBe(LANGUAGES.length);
  });

  it("returns undefined when updating a missing question", async () => {
    const store = createUserStore();

    await expect(updateCustomQuestion("missing", baseDraft(), store)).resolves.toBeUndefined();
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

    const second = await addCustomQuestion(baseDraft({ categoria: "b" }), store);
    const afterAdd = customQuestionsSnapshot(store);

    expect(afterAdd).not.toBe(initial);
    expect(afterAdd).toHaveLength(2);
    expect(customQuestionsSnapshot(store)).toBe(afterAdd);

    await updateCustomQuestion(second.id, baseDraft({ categoria: "b" }), store);

    expect(customQuestionsSnapshot(store)).not.toBe(afterAdd);
    expect(customQuestionsSnapshot(store)).toBe(customQuestionsSnapshot(store));
  });
});

describe("useCustomQuestions", () => {
  it("keeps a stable snapshot until the custom tables change", async () => {
    const store = createUserStore();
    await addCustomQuestion(baseDraft(), store);

    const snapshots: Array<readonly StoredCustomQuestion[]> = [];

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
