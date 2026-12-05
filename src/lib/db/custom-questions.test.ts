import "fake-indexeddb/auto";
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
} from "./custom-questions.ts";
import type { StoredCustomQuestion } from "./custom-questions.ts";
import { customContentRowId } from "./keys.ts";
import { createMediaStore, hasMedia } from "./media.ts";
import { createStorePersistence } from "./persist.ts";
import { recordAnswer } from "./progress.ts";
import { createUserStore, userStore } from "./store.ts";
import { LANGUAGES } from "./types.ts";
import type { CustomQuestionDraft } from "./types.ts";

const mediaStore = createMediaStore(userStore());

const nodeBuffer = await vi.importActual<{
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
}>("node:buffer");

const pngBlob = (): Blob =>
  new nodeBuffer.Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], {
    type: "image/png",
  });

const legacyContentRow = (lang: "ro" | "en", text: string) => ({
  questionId: "a-custom-legacy",
  lang,
  text,
  answers: {
    a: { text: `${lang}-a`, imageId: null },
    b: { text: `${lang}-b`, imageId: null },
  },
  search: "",
  imageId: null,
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

const seedTranslated = async (): Promise<StoredCustomQuestion> => {
  userStore().setValue("lang", "ro");
  return await addCustomQuestion(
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

const anyNumber = (): unknown => expect.any(Number);

describe("custom questions integration", () => {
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
        baseDraft({
          q: { text: { ro: "Întrebare", en: "Question" } },
          ans: {
            a: { text: { ro: "Răspuns A", en: "Answer A" } },
            b: { text: { ro: "Răspuns B", en: "Answer B" } },
          },
        }),
        store
      );
      const before = customQuestionsSnapshot(store);

      expect({
        count: before.length,
        first: before[0],
        ro: quizText(before[0], "ro"),
        en: quizText(before[0], "en"),
      }).toStrictEqual({
        count: 1,
        first: created,
        ro: "Întrebare",
        en: "Question",
      });

      await persistence.destroy();

      const reopened = createUserStore();
      const second = createStorePersistence(reopened, dbName);
      await second.ready;

      const after = customQuestionsSnapshot(reopened);

      expect({
        snapshot: after,
        id: after[0]?.id,
        roAnswerB: after[0]?.content.ro?.ans.b.text,
      }).toStrictEqual({
        snapshot: before,
        id: created.id,
        roAnswerB: "Răspuns B",
      });

      await second.destroy();
    });

    it("stores all four languages independently in one content row each", async () => {
      const store = createUserStore();
      const created = await addCustomQuestion(
        baseDraft({
          q: {
            text: {
              ro: "Întrebare",
              en: "Question",
              de: "Frage",
              hu: "Kérdés",
            },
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
          store.hasRow("customContent", customContentRowId(created.id, lang))
        ).toBeTruthy();
        expect(stored.content[lang]?.ans.a.text).toBe(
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

    it("stores and reads the explicit primary language", async () => {
      const store = createUserStore();
      const created = await addCustomQuestion(
        baseDraft({
          primaryLang: "en",
          q: { text: { en: "Question" } },
          ans: {
            a: { text: { en: "Answer A" } },
            b: { text: { en: "Answer B" } },
          },
        }),
        store
      );

      expect({
        primaryLang: created.primaryLang,
        stored: store.getCell("customQuestions", created.id, "primaryLang"),
        snapshot: customQuestionsSnapshot(store)[0]?.primaryLang,
        ro: store.hasRow("customContent", customContentRowId(created.id, "ro")),
        en: store.hasRow("customContent", customContentRowId(created.id, "en")),
      }).toStrictEqual({
        primaryLang: "en",
        stored: "en",
        snapshot: "en",
        ro: false,
        en: true,
      });
    });

    it("infers the primary language for rows stored before it existed", () => {
      const store = createUserStore();
      const legacyRow = {
        categoria: "a",
        correct: "a",
        createdAt: 1,
        updatedAt: 1,
      };

      store.setRow("customQuestions", "a-custom-legacy", legacyRow);
      store.setRow(
        "customContent",
        customContentRowId("a-custom-legacy", "en"),
        legacyContentRow("en", "English only")
      );

      expect(customQuestionsSnapshot(store)[0]?.primaryLang).toBe("en");

      store.setRow(
        "customContent",
        customContentRowId("a-custom-legacy", "ro"),
        legacyContentRow("ro", "Doar română")
      );

      expect(customQuestionsSnapshot(store)[0]?.primaryLang).toBe("ro");
    });

    it("rejects a draft with a half-translated language", async () => {
      const store = createUserStore();

      await expect(
        addCustomQuestion(
          baseDraft({
            q: { text: { ro: "Întrebare", en: "Question" } },
          }),
          store
        )
      ).rejects.toThrow(/"en" translation/u);

      expect(store.getRowCount("customQuestions")).toBe(0);
      expect(store.getRowCount("customContent")).toBe(0);
    });

    it("lets the primary language change only to a complete language", async () => {
      const store = createUserStore();
      const created = await addCustomQuestion(
        baseDraft({
          q: { text: { ro: "Întrebare", en: "Question" } },
          ans: {
            a: { text: { ro: "Răspuns A", en: "Answer A" } },
            b: { text: { ro: "Răspuns B", en: "Answer B" } },
          },
        }),
        store
      );

      await expect(
        updateCustomQuestion(
          created.id,
          baseDraft({
            primaryLang: "de",
            q: { text: { ro: "Întrebare", en: "Question" } },
            ans: {
              a: { text: { ro: "Răspuns A", en: "Answer A" } },
              b: { text: { ro: "Răspuns B", en: "Answer B" } },
            },
          }),
          store
        )
      ).rejects.toThrow(/primary language "de"/u);

      const updated = await updateCustomQuestion(
        created.id,
        baseDraft({
          primaryLang: "en",
          q: { text: { ro: "Întrebare", en: "Question" } },
          ans: {
            a: { text: { ro: "Răspuns A", en: "Answer A" } },
            b: { text: { ro: "Răspuns B", en: "Answer B" } },
          },
        }),
        store
      );

      expect(updated?.primaryLang).toBe("en");
      expect(customQuestionsSnapshot(store)[0]?.primaryLang).toBe("en");
    });

    it("gives every question a distinct id in a batch", async () => {
      const store = createUserStore();
      const created = await addCustomQuestions(
        [baseDraft(), baseDraft(), baseDraft({ categoria: "b" })],
        store
      );

      expect(new Set(created.map((question) => question.id)).size).toBe(3);
      expect(created.map((question) => question.categoria)).toStrictEqual([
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
        primaryLang: "ro",
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
      });
      expect(store.getRow("customQuestions", "a-custom-pinned")).toMatchObject({
        categoria: "a",
        primaryLang: "ro",
        correct: "a",
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
      });
      expect(
        store.hasRow(
          "customContent",
          customContentRowId("a-custom-pinned", "ro")
        )
      ).toBeTruthy();
      expect(
        store.hasRow(
          "customContent",
          customContentRowId("a-custom-pinned", "en")
        )
      ).toBeFalsy();
      expect(customQuestionsSnapshot(store)[0]).toStrictEqual(created);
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
      ).toBeTruthy();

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
      ).rejects.toThrow(/already exists/u);

      expect({
        questions: customQuestionsSnapshot(store),
        contentCount: store.getRowCount("customContent"),
        content: store.getTable("customContent"),
        hasNew: store.hasRow("customQuestions", "b-custom-new"),
      }).toStrictEqual({
        questions: before,
        contentCount: 1,
        content: beforeContent,
        hasNew: false,
      });

      await expect(
        addCustomQuestions(
          [
            baseDraft({ id: "a-custom-duplicate" }),
            baseDraft({ id: "a-custom-duplicate" }),
          ],
          store
        )
      ).rejects.toThrow(/more than once/u);
      expect(customQuestionsSnapshot(store)).toStrictEqual(before);
    });

    it("generates ids when drafts omit or blank their id", async () => {
      const store = createUserStore();
      const created = await addCustomQuestion(baseDraft(), store);
      const blank = await addCustomQuestion(baseDraft({ id: "" }), store);
      const stamped = await addCustomQuestion(
        baseDraft({ id: "", createdAt: 1_600_000_000_000 }),
        store
      );

      expect(created.id).toMatch(/^a-custom-[0-9a-z]+-0-[0-9a-z]+$/u);
      expect(blank.id).toMatch(/^a-custom-[0-9a-z]+-0-[0-9a-z]+$/u);
      expect(blank.id).not.toBe("a-custom-");
      expect(stamped.createdAt).toBe(1_600_000_000_000);
      expect(stamped.id).toMatch(/^a-custom-[0-9a-z]+-0-[0-9a-z]+$/u);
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

      if (updated === undefined) {
        throw new Error("expected an updated question");
      }
      const nextId = updated.id;
      expect({
        changed: nextId !== created.id,
        prefixed: nextId.startsWith("b-custom-"),
        oldQuestion: store.hasRow("customQuestions", created.id),
        oldProgress: store.hasRow("progress", created.id),
      }).toStrictEqual({
        changed: true,
        prefixed: true,
        oldQuestion: false,
        oldProgress: false,
      });
      expect(
        store.hasRow("customContent", customContentRowId(created.id, "ro"))
      ).toBeFalsy();
      expect(
        store.hasRow("customContent", customContentRowId(nextId, "ro"))
      ).toBeTruthy();
      expect(
        store.hasRow("customContent", customContentRowId(nextId, "en"))
      ).toBeFalsy();
      expect({
        progress: { ...store.getRow("progress", nextId) },
        ids: customQuestionsSnapshot(store).map((question) => question.id),
        createdAt: updated.createdAt,
      }).toStrictEqual({
        progress: {
          questionId: nextId,
          categoria: "b",
          verdict: "correct",
          answeredAt: progress.answeredAt,
          attempts: 2,
        },
        ids: [nextId],
        createdAt: created.createdAt,
      });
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

      if (imageId === undefined) {
        throw new Error("expected a stored image");
      }
      await expect(hasMedia(imageId)).resolves.toBeTruthy();

      await removeCustomQuestion(created.id, store);

      expect(store.hasRow("customQuestions", created.id)).toBeFalsy();
      for (const lang of LANGUAGES) {
        expect(
          store.hasRow("customContent", customContentRowId(created.id, lang))
        ).toBeFalsy();
      }
      await expect(hasMedia(imageId)).resolves.toBeTruthy();
      expect(customQuestionsSnapshot(store)).toStrictEqual([]);
    });

    it("rejects invalid drafts without writing any row", async () => {
      const store = createUserStore();
      const cases: [string, unknown][] = [
        ["blank category", baseDraft({ categoria: "  " })],
        ["one answer", baseDraft({ ans: { a: { text: { ro: "A" } } } })],
        [
          "twenty-one answers",
          baseDraft({
            ans: Object.fromEntries(
              Array.from({ length: 21 }, (_, index) => [
                String.fromCodePoint(97 + index),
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
        ["non-string text", { ...baseDraft(), q: { text: { ro: 42 } } }],
      ];

      const accepted = await Promise.all(
        cases.map(async ([label, draft]) => {
          try {
            await addCustomQuestion(Object.assign(baseDraft(), draft), store);
            return label;
          } catch {
            return null;
          }
        })
      );

      expect(accepted.filter((label) => label !== null)).toStrictEqual([]);
      expect(store.getRowCount("customQuestions")).toBe(0);
      expect(store.getRowCount("customContent")).toBe(0);
    });

    it("leaves an existing question untouched when an edit is rejected", async () => {
      const store = createUserStore();
      const created = await addCustomQuestion(baseDraft(), store);

      await expect(
        updateCustomQuestion(created.id, baseDraft({ q: { text: {} } }), store)
      ).rejects.toThrow(Error);

      expect(customQuestionsSnapshot(store)).toStrictEqual([created]);
      expect(store.getRowCount("customContent")).toBe(1);
    });

    it("returns undefined when updating a missing question", async () => {
      const store = createUserStore();

      await expect(
        updateCustomQuestion("missing", baseDraft(), store)
      ).resolves.toBeUndefined();
      expect(store.getRowCount("customQuestions")).toBe(0);
    });

    it("ignores unrelated store changes", async () => {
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

      expect(customQuestionsSnapshot(store)).toStrictEqual(initial);

      const second = await addCustomQuestion(
        baseDraft({ categoria: "b" }),
        store
      );
      const afterAdd = customQuestionsSnapshot(store);

      expect({
        count: afterAdd.length,
        categories: afterAdd.map((question) => question.categoria),
      }).toStrictEqual({ count: 2, categories: ["a", "b"] });

      await updateCustomQuestion(
        second.id,
        baseDraft({ categoria: "b", q: { text: { ro: "Altă întrebare" } } }),
        store
      );

      const latest = customQuestionsSnapshot(store);

      expect(
        latest.find((question) => question.id === second.id)?.content.ro?.q.text
      ).toBe("Altă întrebare");
    });
  });

  describe(customQuestionsSnapshot, () => {
    it("returns the current snapshot when the custom tables change", async () => {
      const store = createUserStore();
      await addCustomQuestion(baseDraft(), store);

      const initial = customQuestionsSnapshot(store);

      store.setValue("lang", "de");
      expect(customQuestionsSnapshot(store)).toStrictEqual(initial);

      await addCustomQuestion(baseDraft({ categoria: "b" }), store);

      const updated = customQuestionsSnapshot(store);
      expect(updated.map((question) => question.categoria)).toStrictEqual([
        "a",
        "b",
      ]);
    });
  });

  describe(searchCustom, () => {
    it("matches primary text in any language and prefers the active translation", async () => {
      const created = await seedTranslated();

      expect(searchCustom("animale", userStore())).toStrictEqual([
        {
          id: created.id,
          categoria: "a",
          text: "Întrebare despre animale",
          lang: "ro",
          source: "custom",
          position: anyNumber(),
        },
      ]);
      expect(searchCustom("animale", userStore(), "en")).toStrictEqual([
        {
          id: created.id,
          categoria: "a",
          text: "Întrebare despre animale",
          lang: "ro",
          source: "custom",
          position: anyNumber(),
        },
      ]);
      expect(searchCustom("animals", userStore(), "en")).toStrictEqual([
        {
          id: created.id,
          categoria: "a",
          text: "Question about animals",
          lang: "en",
          source: "custom",
          position: anyNumber(),
        },
      ]);
    });

    it("folds diacritics on both the query and the stored search text", async () => {
      const created = await seedTranslated();

      expect(
        searchCustom("intrebare", userStore()).map((result) => result.id)
      ).toStrictEqual([created.id]);
      expect(
        searchCustom("ÎNTREBARE", userStore()).map((result) => result.id)
      ).toStrictEqual([created.id]);
      expect(
        searchCustom("raspuns", userStore()).map((result) => result.id)
      ).toStrictEqual([created.id]);
    });

    it("returns nothing for empty or whitespace-only queries", () => {
      expect(searchCustom("", userStore())).toStrictEqual([]);
      expect(searchCustom("   ", userStore())).toStrictEqual([]);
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

      expect(searchCustom("animal", userStore(), "ro")).toHaveLength(3);
      expect(searchCustom("animal", userStore(), "ro", 2)).toHaveLength(2);
      expect(searchCustom("animal", userStore(), "ro", 0)).toStrictEqual([]);
      expect(searchCustom("animal", userStore(), "ro", -5)).toStrictEqual([]);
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

      expect(
        searchCustom("animal", userStore(), "ro").map((result) => result.id)
      ).toStrictEqual([created.id]);
    });
  });
});
