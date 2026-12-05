import { describe, expect, it } from "vite-plus/test";

import { loadBuiltinQuestionMap } from "./builtin-corpus.ts";
import { categoriesSnapshot, hiddenCategoryIds } from "./categories.ts";
import { addCategory } from "./category-write.ts";
import { customQuestionsSnapshot } from "./custom-questions.ts";
import { hideCategory } from "./hidden-categories.ts";
import { importQuestionSet } from "./import-question-set.ts";
import { questionEditsSnapshot, saveQuestionEdit } from "./question-edits.ts";
import { createUserStore } from "./store.ts";
import type { CustomQuestionDraft } from "./types.ts";
import { ulid } from "./ulid.ts";
import type {
  ParsedBuiltin,
  ParsedQuestionEdit,
  ParsedQuestionSet,
  QuestionSetCategory,
} from "./zip.ts";

const CUSTOM_ID = "01j8z6m8c9x4q2v7w3t5y6b1n0";
const requiredId = (value: string | undefined): string => {
  if (value === undefined) {
    throw new Error("expected an id");
  }
  return value;
};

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
  version: 1 | 2 | 3,
  drafts: CustomQuestionDraft[],
  categories: QuestionSetCategory[] = [],
  edits: ParsedQuestionEdit[] = [],
  builtins: ParsedBuiltin[] = []
): ParsedQuestionSet => ({
  version,
  categories,
  drafts,
  edits,
  builtins,
});

const edit = (
  overrides: Partial<ParsedQuestionEdit> = {}
): ParsedQuestionEdit => ({
  id: "b-1",
  updatedAt: 200,
  draft: draft("b", { q: { text: { ro: "Editat" } } }),
  ...overrides,
});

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

    expect(result).toStrictEqual({
      imported: 1,
      restored: 0,
      edits: 0,
      categories: 1,
    });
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
      [requiredId(existing), OTHER_ID].toSorted()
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
    const customId = requiredId(byText.get("A doua")?.categoria);
    expect({
      imported: result,
      prima: byText.get("Prima")?.categoria,
      freshId: customId !== "Semne",
      third: byText.get("A treia")?.categoria,
      primaryLang: byText.get("A doua")?.primaryLang,
      labels: categoriesSnapshot(store).find((entry) => entry.id === customId)
        ?.labels,
    }).toStrictEqual({
      imported: { imported: 3, restored: 0, edits: 0, categories: 1 },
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

    expect(result).toStrictEqual({
      imported: 1,
      restored: 1,
      edits: 0,
      categories: 0,
    });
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

  it("imports a v3 built-in edit", async () => {
    const store = createUserStore();

    const result = await importQuestionSet(setOf(3, [], [], [edit()]), store, {
      language: "ro",
      now: 100,
    });

    expect(result).toStrictEqual({
      imported: 0,
      restored: 0,
      edits: 1,
      categories: 0,
    });
    const [stored] = questionEditsSnapshot(store);
    expect(stored).toMatchObject({
      id: "b-1",
      categoria: "b",
      createdAt: 200,
      updatedAt: 200,
    });
    expect(stored?.content.ro?.q.text).toBe("Editat");
  });

  it("replaces an existing built-in edit", async () => {
    const store = createUserStore();
    await saveQuestionEdit({ ...draft("b"), id: "b-1" }, store);

    const result = await importQuestionSet(
      setOf(
        3,
        [],
        [],
        [
          edit({
            updatedAt: 300,
            draft: draft("b", { q: { text: { ro: "Nou" } } }),
          }),
        ]
      ),
      store,
      { language: "ro", now: 400 }
    );

    expect(result).toStrictEqual({
      imported: 0,
      restored: 0,
      edits: 1,
      categories: 0,
    });
    const edits = questionEditsSnapshot(store);
    expect(edits).toHaveLength(1);
    expect(edits[0]?.content.ro?.q.text).toBe("Nou");
    expect(edits[0]?.updatedAt).toBe(300);
  });

  it("rejects an edit for an unknown built-in question", async () => {
    const store = createUserStore();

    await expect(
      importQuestionSet(setOf(3, [], [], [edit({ id: "z-1" })]), store, {
        language: "ro",
        now: 100,
      })
    ).rejects.toThrow("does not exist");

    expect(questionEditsSnapshot(store)).toStrictEqual([]);
  });

  it("rejects an edit whose category does not match its id", async () => {
    const store = createUserStore();

    await expect(
      importQuestionSet(
        setOf(
          3,
          [],
          [],
          [edit({ draft: draft("a", { q: { text: { ro: "Greșit" } } }) })]
        ),
        store,
        { language: "ro", now: 100 }
      )
    ).rejects.toThrow("does not belong");

    expect(questionEditsSnapshot(store)).toStrictEqual([]);
  });

  it("writes nothing when an edit is invalid", async () => {
    const store = createUserStore();

    await expect(
      importQuestionSet(
        setOf(
          3,
          [draft(CUSTOM_ID)],
          [category(CUSTOM_ID, { ro: "Una" })],
          [edit({ id: "z-1" })]
        ),
        store,
        { language: "ro", now: 100 }
      )
    ).rejects.toThrow("does not exist");

    expect(store.hasRow("categories", CUSTOM_ID)).toBeFalsy();
    expect(customQuestionsSnapshot(store)).toStrictEqual([]);
    expect(questionEditsSnapshot(store)).toStrictEqual([]);
  });

  it("rejects an empty set before writing", async () => {
    const store = createUserStore();

    await expect(
      importQuestionSet(setOf(3, [], [], []), store, {
        language: "ro",
        now: 100,
      })
    ).rejects.toThrow("no questions or edits");
  });

  it("imports a per-language built-in override", async () => {
    const store = createUserStore();

    const result = await importQuestionSet(
      setOf(
        3,
        [],
        [],
        [],
        [
          {
            id: "b-1",
            categoria: "b",
            languages: {
              ro: {
                correct: ["b"],
                q: { text: { ro: "Schimbat" } },
                ans: {
                  a: { text: { ro: "Da" } },
                  b: { text: { ro: "Nu" } },
                },
              },
            },
          },
        ]
      ),
      store,
      { language: "ro", now: 100 }
    );

    expect(result).toStrictEqual({
      imported: 0,
      restored: 0,
      edits: 1,
      categories: 0,
    });
    const storedEdit = questionEditsSnapshot(store).find(
      (entry) => entry.id === "b-1"
    );
    expect(storedEdit?.content.ro?.q.text).toBe("Schimbat");
    expect(storedEdit?.content.ro?.correct).toBe("b");
    expect(storedEdit?.content.en).toBeUndefined();
  });

  it("removes a built-in override when the file matches the bundle", async () => {
    const store = createUserStore();
    const corpus = await loadBuiltinQuestionMap();
    const bundled = corpus.get("b-1");
    const language = bundled?.languages.ro;
    if (language === undefined) {
      throw new Error("Expected b-1 in the built-in corpus.");
    }
    const original: ParsedBuiltin = {
      id: "b-1",
      categoria: "b",
      languages: {
        ro: {
          correct: language.correct,
          q: { text: { ro: language.text } },
          ans: Object.fromEntries(
            Object.entries(language.answers).map(([key, text]) => [
              key,
              { text: { ro: text } },
            ])
          ),
        },
      },
    };
    const changed: ParsedBuiltin = {
      ...original,
      languages: {
        ro: {
          correct: ["b"],
          q: { text: { ro: "Schimbat" } },
          ans: original.languages.ro?.ans ?? {},
        },
      },
    };

    await importQuestionSet(setOf(3, [], [], [], [changed]), store, {
      language: "ro",
      now: 100,
    });
    expect(
      questionEditsSnapshot(store).some((entry) => entry.id === "b-1")
    ).toBeTruthy();

    await importQuestionSet(setOf(3, [], [], [], [original]), store, {
      language: "ro",
      now: 200,
    });
    expect(
      questionEditsSnapshot(store).some((entry) => entry.id === "b-1")
    ).toBeFalsy();
  });
});
