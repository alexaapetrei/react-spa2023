import { describe, expect, it } from "vite-plus/test";

import { categoriesSnapshot, hiddenCategoryIds } from "./categories.ts";
import { addCategory } from "./category-write.ts";
import { customQuestionsSnapshot } from "./custom-questions.ts";
import { hideCategory } from "./hidden-categories.ts";
import { importQuestionSet } from "./import-question-set.ts";
import { createUserStore } from "./store.ts";
import type { CustomQuestionDraft } from "./types.ts";
import { ulid } from "./ulid.ts";
import type { ParsedQuestionSet, QuestionSetCategory } from "./zip.ts";

const CUSTOM_ID = "01j8z6m8c9x4q2v7w3t5y6b1n0";
const OTHER_ID = "01j8z6m8c9x4q2v7w3t5y6b1n1";

const draft = (
  categoria: string,
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  categoria,
  primaryLang: "ro",
  correct: ["a"],
  q: { text: { ro: "Întrebare" } },
  ans: {
    a: { text: { ro: "Da" } },
    b: { text: { ro: "Nu" } },
  },
  ...overrides,
});

const v1Draft = (categoria: string, text: string): CustomQuestionDraft => {
  const value = draft(categoria, { q: { text: { ro: text } } });
  delete value.primaryLang;
  return value;
};

const setOf = (
  version: 1 | 2,
  drafts: CustomQuestionDraft[],
  categories: QuestionSetCategory[] = []
): ParsedQuestionSet => ({ version, categories, drafts, edits: [] });

const category = (id: string, labels: QuestionSetCategory["labels"]) => ({
  id,
  labels,
});

describe(importQuestionSet, () => {
  it("imports a v2 custom category with its labels and primary language", async () => {
    const store = createUserStore();

    const result = await importQuestionSet(
      setOf(
        2,
        [
          draft(CUSTOM_ID, {
            primaryLang: "en",
            q: { text: { en: "Question" } },
            ans: {
              a: { text: { en: "Yes" } },
              b: { text: { en: "No" } },
            },
          }),
        ],
        [category(CUSTOM_ID, { ro: "Legislație nouă", en: "New legislation" })]
      ),
      store,
      { language: "ro", now: 100 }
    );

    expect(result).toStrictEqual({ imported: 1, restored: 0 });
    expect(
      categoriesSnapshot(store).find((entry) => entry.id === CUSTOM_ID)?.labels
    ).toStrictEqual({ ro: "Legislație nouă", en: "New legislation" });
    expect(customQuestionsSnapshot(store)[0]).toMatchObject({
      categoria: CUSTOM_ID,
      primaryLang: "en",
    });
  });

  it("reuses an existing category id and keeps its local labels", async () => {
    const store = createUserStore();
    addCategory({ ro: "Eticheta locală" }, store, { id: CUSTOM_ID, now: 1 });

    await importQuestionSet(
      setOf(2, [draft(CUSTOM_ID)], [category(CUSTOM_ID, { en: "Imported" })]),
      store,
      { language: "ro", now: 100 }
    );

    const stored = categoriesSnapshot(store).find(
      (entry) => entry.id === CUSTOM_ID
    );
    expect(stored?.labels).toStrictEqual({ ro: "Eticheta locală" });
    expect(store.getRow("categories", CUSTOM_ID).labelEn).toBeUndefined();
  });

  it("creates a second category when the imported name already exists", async () => {
    const store = createUserStore();
    addCategory({ ro: "Semne" }, store, { now: 1 });
    const existing = categoriesSnapshot(store).find(
      (entry) => !entry.builtIn
    )?.id;

    await importQuestionSet(
      setOf(2, [draft(OTHER_ID)], [category(OTHER_ID, { ro: "Semne" })]),
      store,
      { language: "ro", now: 100 }
    );

    const matching = categoriesSnapshot(store).filter(
      (entry) => !entry.builtIn && entry.labels.ro === "Semne"
    );
    expect(matching).toHaveLength(2);
    expect(matching.map((entry) => entry.id).toSorted()).toStrictEqual(
      [existing as string, OTHER_ID].toSorted()
    );
  });

  it("maps v1 built-in names and auto-creates other categories", async () => {
    const store = createUserStore();

    const result = await importQuestionSet(
      setOf(1, [
        v1Draft("a", "Prima"),
        v1Draft("Semne", "A doua"),
        v1Draft("Semne", "A treia"),
      ]),
      store,
      { language: "de", now: 100 }
    );

    const questions = customQuestionsSnapshot(store);
    const byText = new Map(
      questions.map((question) => [question.content.ro?.q.text, question])
    );
    const customId = byText.get("A doua")?.categoria as string;
    expect({
      imported: result,
      prima: byText.get("Prima")?.categoria,
      freshId: customId !== "Semne",
      third: byText.get("A treia")?.categoria,
      primaryLang: byText.get("A doua")?.primaryLang,
      labels: categoriesSnapshot(store).find((entry) => entry.id === customId)
        ?.labels,
    }).toStrictEqual({
      imported: { imported: 3, restored: 0 },
      prima: "a",
      freshId: true,
      third: customId,
      primaryLang: "ro",
      labels: { de: "Semne" },
    });
  });

  it("gives every imported question a new id, so re-importing duplicates", async () => {
    const store = createUserStore();
    const set = setOf(
      2,
      [draft(CUSTOM_ID)],
      [category(CUSTOM_ID, { ro: "Una" })]
    );

    await importQuestionSet(set, store, { language: "ro", now: 100 });
    await importQuestionSet(set, store, { language: "ro", now: 200 });

    const questions = customQuestionsSnapshot(store);
    expect(questions).toHaveLength(2);
    expect(new Set(questions.map((question) => question.id)).size).toBe(2);
    expect(
      questions.every((question) => question.categoria === CUSTOM_ID)
    ).toBeTruthy();
  });

  it("restores a hidden built-in that an imported question targets", async () => {
    const store = createUserStore();
    hideCategory("a", store, { now: 1 });

    const result = await importQuestionSet(setOf(1, [draft("a")]), store, {
      language: "ro",
      now: 100,
    });

    expect(result).toStrictEqual({ imported: 1, restored: 1 });
    expect(hiddenCategoryIds(store).has("a")).toBeFalsy();
  });

  it("writes nothing when any question is invalid", async () => {
    const store = createUserStore();
    const partialTranslation = draft(CUSTOM_ID, {
      q: { text: { ro: "Întrebare", en: "Question" } },
    });

    await expect(
      importQuestionSet(
        setOf(
          2,
          [draft(CUSTOM_ID), partialTranslation],
          [category(CUSTOM_ID, { ro: "Una" })]
        ),
        store,
        { language: "ro", now: 100 }
      )
    ).rejects.toThrow("must include the question and every answer");

    expect(store.hasRow("categories", CUSTOM_ID)).toBeFalsy();
    expect(customQuestionsSnapshot(store)).toStrictEqual([]);
  });

  it("rejects a v2 draft whose category is absent from the definitions", async () => {
    const store = createUserStore();
    const missing = ulid();

    await expect(
      importQuestionSet(setOf(2, [draft(missing)]), store, {
        language: "ro",
        now: 100,
      })
    ).rejects.toThrow("is not defined in this set");

    expect(customQuestionsSnapshot(store)).toStrictEqual([]);
  });

  it("rejects answer keys outside a-t before writing", async () => {
    const store = createUserStore();

    await expect(
      importQuestionSet(
        setOf(
          2,
          [
            draft(CUSTOM_ID, {
              correct: ["u"],
              ans: {
                a: { text: { ro: "Da" } },
                u: { text: { ro: "Nu" } },
              },
            }),
          ],
          [category(CUSTOM_ID, { ro: "Una" })]
        ),
        store,
        { language: "ro", now: 100 }
      )
    ).rejects.toThrow("is not between a and t");

    expect(customQuestionsSnapshot(store)).toStrictEqual([]);
  });
});
