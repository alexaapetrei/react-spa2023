import { describe, expect, it } from "vite-plus/test";

import {
  contentFromRow,
  contentRow,
  contentSearchText,
  metaFromRow,
  questionRow,
  storedFromDraft,
  toQuizQuestion,
  validateDraft,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { customContentRowId } from "./keys.ts";
import type { Language, MediaId, CustomQuestionDraft } from "./types.ts";
import { LANGUAGES } from "./types.ts";

const mediaId = (hex: string): MediaId =>
  hex.repeat(64).slice(0, 64) as MediaId;

const IMAGE = mediaId("a");

const baseDraft = (): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: { text: { ro: "Întrebare" } },
  ans: {
    a: { text: { ro: "Răspuns A" } },
    b: { text: { ro: "Răspuns B" } },
  },
});

const manyAnswers = (count: number): CustomQuestionDraft["ans"] =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      String.fromCharCode(97 + index),
      { text: { ro: `Răspuns ${index}` } },
    ])
  );

const storedFixture = (): StoredCustomQuestion => {
  const draft = baseDraft();
  return storedFromDraft({
    id: "a-custom-1",
    draft,
    createdAt: 1000,
    updatedAt: 2000,
    mediaIds: new Map(),
  });
};

describe(validateDraft, () => {
  it("accepts a complete draft", () => {
    expect(() => validateDraft(baseDraft())).not.toThrow();
  });

  it("accepts an image-only question", () => {
    const draft: CustomQuestionDraft = {
      ...baseDraft(),
      q: { text: {}, image: new Blob(["x"], { type: "image/png" }) },
    };

    expect(() => validateDraft(draft)).not.toThrow();
  });

  it("rejects every malformed draft with a precise message", () => {
    const cases: [string, CustomQuestionDraft, RegExp][] = [
      [
        "blank category",
        { ...baseDraft(), categoria: "   " },
        /non-empty category/,
      ],
      [
        "one answer",
        { ...baseDraft(), ans: { a: { text: { ro: "A" } } } },
        /between 2 and 20/,
      ],
      [
        "twenty-one answers",
        { ...baseDraft(), ans: manyAnswers(21) },
        /between 2 and 20/,
      ],
      [
        "no correct key",
        { ...baseDraft(), correct: [] },
        /at least one correct answer/,
      ],
      [
        "unknown correct key",
        { ...baseDraft(), correct: ["a", "z"] },
        /not one of the answers/,
      ],
      [
        "repeated correct key",
        { ...baseDraft(), correct: ["a", "a"] },
        /more than once/,
      ],
      [
        "empty question",
        { ...baseDraft(), q: { text: {} } },
        /at least one language/,
      ],
      [
        "empty answer",
        { ...baseDraft(), ans: { a: { text: { ro: "A" } }, b: { text: {} } } },
        /Answer "b" needs/,
      ],
      [
        "non-string text",
        {
          ...baseDraft(),
          q: { text: { ro: 42 } },
        } as unknown as CustomQuestionDraft,
        /must be a string/,
      ],
      [
        "unknown language",
        {
          ...baseDraft(),
          q: { text: { fr: "Bonjour" } },
        } as unknown as CustomQuestionDraft,
        /unsupported language/,
      ],
      [
        "non-blob image",
        {
          ...baseDraft(),
          q: { text: { ro: "x" }, image: "nope" },
        } as unknown as CustomQuestionDraft,
        /image must be a Blob/,
      ],
      [
        "missing answers record",
        { ...baseDraft(), ans: undefined } as unknown as CustomQuestionDraft,
        /answers record/,
      ],
      [
        "blank answer key",
        {
          ...baseDraft(),
          ans: { "": { text: { ro: "A" } }, b: { text: { ro: "B" } } },
        },
        /Answer keys must not be empty/,
      ],
      [
        "multi-character answer key",
        {
          ...baseDraft(),
          ans: { aa: { text: { ro: "A" } }, b: { text: { ro: "B" } } },
        },
        /single character/,
      ],
    ];

    for (const [label, draft, message] of cases) {
      expect(() => validateDraft(draft), label).toThrow(message);
    }
  });
});

describe(storedFromDraft, () => {
  it("keeps one content entry per language and shares images across them", () => {
    const image = new Blob(["image"], { type: "image/png" });
    const draft: CustomQuestionDraft = {
      categoria: "a",
      correct: ["a", "c"],
      q: { text: { ro: "Întrebare", en: "Question" }, image },
      ans: {
        a: { text: { ro: "Răspuns A" }, image },
        b: { text: { ro: "Răspuns B" } },
        c: { text: { ro: "Răspuns C" } },
      },
    };

    const stored = storedFromDraft({
      id: "a-custom-1",
      draft,
      createdAt: 1000,
      updatedAt: 2000,
      mediaIds: new Map([[image, IMAGE]]),
    });

    expect(Object.keys(stored.content)).toEqual([...LANGUAGES]);
    expect(stored).toMatchObject({
      id: "a-custom-1",
      categoria: "a",
      v: "ac",
      createdAt: 1000,
      updatedAt: 2000,
    });
    expect(stored.content.ro?.q).toEqual({ text: "Întrebare", imageId: IMAGE });
    expect(stored.content.en?.q).toEqual({ text: "Question", imageId: IMAGE });
    expect(stored.content.de?.q).toEqual({ text: "", imageId: IMAGE });
    expect(stored.content.hu?.q).toEqual({ text: "", imageId: IMAGE });
    expect(stored.content.en?.ans.a).toEqual({ text: "", imageId: IMAGE });
    expect(stored.content.en?.ans.b).toEqual({ text: "" });
    expect(Object.keys(stored.content.hu?.ans ?? {})).toEqual(["a", "b", "c"]);
  });
});

describe("row mapping", () => {
  it("writes the joined correct keys into the question row", () => {
    expect(questionRow(storedFixture())).toEqual({
      categoria: "a",
      correct: "a",
      createdAt: 1000,
      updatedAt: 2000,
    });
  });

  it("maps language content to a content row and back", () => {
    const stored = storedFixture();
    const content = stored.content.ro!;
    const rowId = customContentRowId(stored.id, "ro");

    const row = contentRow(stored.id, "ro", content);

    expect(row).toEqual({
      questionId: "a-custom-1",
      lang: "ro",
      text: "Întrebare",
      answers: {
        a: { text: "Răspuns A", imageId: null },
        b: { text: "Răspuns B", imageId: null },
      },
      search: "intrebare raspuns a raspuns b",
      imageId: null,
    });
    expect(contentFromRow(rowId, row)).toEqual({
      questionId: "a-custom-1",
      lang: "ro",
      content,
    });
    expect(contentSearchText(content)).toBe("intrebare raspuns a raspuns b");
  });

  it("decodes a question row", () => {
    expect(metaFromRow(questionRow(storedFixture()))).toEqual({
      categoria: "a",
      v: "a",
      createdAt: 1000,
      updatedAt: 2000,
    });
  });

  it("ignores malformed rows instead of throwing", () => {
    expect(metaFromRow({ categoria: "a" })).toBeUndefined();
    expect(contentFromRow("missing|ro", { text: 42 })).toBeUndefined();
    expect(
      contentFromRow(customContentRowId("q", "ro"), { text: "" })?.questionId
    ).toBe("q");
    expect(
      contentFromRow(customContentRowId("q", "ro"), { text: "ok" })?.content.ans
    ).toEqual({});
  });
});

describe(toQuizQuestion, () => {
  const deImage = mediaId("b");
  const roImage = mediaId("c");
  const question: StoredCustomQuestion = {
    id: "a-custom-1",
    categoria: "a",
    v: "a,c",
    createdAt: 1000,
    updatedAt: 2000,
    content: {
      de: {
        q: { text: "Frage", imageId: deImage },
        ans: { a: { text: "Antwort A" } },
      },
      ro: {
        q: { text: "Întrebare", imageId: roImage },
        ans: { a: { text: "Răspuns A", imageId: roImage } },
      },
      hu: { q: { text: "Kérdés" }, ans: { a: { text: "Válasz A" } } },
    },
  };

  const at = (lang: Language, key: "q" | "a") =>
    key === "q"
      ? toQuizQuestion(question, lang).q
      : toQuizQuestion(question, lang).ans.a;

  it("prefers the requested language", () => {
    expect(at("de", "q")).toEqual({ text: { de: "Frage" }, imageId: deImage });
    expect(at("hu", "q")).toEqual({ text: { hu: "Kérdés" }, imageId: roImage });
  });

  it("falls back to ro, then to any other language", () => {
    expect(at("en", "q")).toEqual({
      text: { en: "Întrebare" },
      imageId: roImage,
    });
    expect(at("en", "a")).toEqual({
      text: { en: "Răspuns A" },
      imageId: roImage,
    });

    const onlyHungarian: StoredCustomQuestion = {
      ...question,
      content: {
        hu: { q: { text: "Kérdés" }, ans: { a: { text: "Válasz A" } } },
      },
    };
    expect(toQuizQuestion(onlyHungarian, "en").q).toEqual({
      text: { en: "Kérdés" },
    });
  });

  it("returns empty text when no language carries content", () => {
    const empty: StoredCustomQuestion = { ...question, content: {} };
    expect(toQuizQuestion(empty, "en")).toEqual({
      id: "a-custom-1",
      q: { text: { en: "" } },
      ans: {},
      v: "ac",
    });
  });

  it("collects answer keys across languages and strips legacy commas", () => {
    const mixed: StoredCustomQuestion = {
      ...question,
      content: {
        ro: { q: { text: "Ro" }, ans: { a: { text: "A" } } },
        en: { q: { text: "En" }, ans: { b: { text: "B" } } },
      },
    };
    const converted = toQuizQuestion(mixed, "en");

    expect(Object.keys(converted.ans)).toEqual(["a", "b"]);
    expect(converted.v).toBe("ac");
  });
});
