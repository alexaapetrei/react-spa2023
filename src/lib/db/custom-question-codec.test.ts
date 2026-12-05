import { describe, expect, it } from "vite-plus/test";

import type { Category } from "../quiz-types.ts";
import {
  contentFromRow,
  contentRow,
  contentSearchText,
  draftFromStored,
  mergedBuiltInQuestion,
  metaFromRow,
  primaryLanguageOfContent,
  questionRow,
  storedFromDraft,
  toQuizQuestion,
  validateDraft,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { customContentRowId, mediaIdFromHash } from "./keys.ts";
import type { Language, MediaId, CustomQuestionDraft } from "./types.ts";

const mediaId = (hex: string): MediaId =>
  mediaIdFromHash(hex.repeat(64).slice(0, 64));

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
      String.fromCodePoint(97 + index),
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
    expect(() => {
      validateDraft(baseDraft());
    }).not.toThrow();
  });

  it("accepts an image-only question", () => {
    const draft: CustomQuestionDraft = {
      ...baseDraft(),
      q: { text: {}, image: new Blob(["x"], { type: "image/png" }) },
    };

    expect(() => {
      validateDraft(draft);
    }).not.toThrow();
  });

  it("rejects every malformed draft with a precise message", () => {
    const cases: [string, unknown, RegExp][] = [
      [
        "blank category",
        { ...baseDraft(), categoria: "   " },
        /non-empty category/u,
      ],
      [
        "one answer",
        { ...baseDraft(), ans: { a: { text: { ro: "A" } } } },
        /between 2 and 20/u,
      ],
      [
        "twenty-one answers",
        { ...baseDraft(), ans: manyAnswers(21) },
        /between 2 and 20/u,
      ],
      [
        "no correct key",
        { ...baseDraft(), correct: [] },
        /at least one correct answer/u,
      ],
      [
        "unknown correct key",
        { ...baseDraft(), correct: ["a", "z"] },
        /not one of the answers/u,
      ],
      [
        "repeated correct key",
        { ...baseDraft(), correct: ["a", "a"] },
        /more than once/u,
      ],
      [
        "empty question",
        { ...baseDraft(), q: { text: {} } },
        /primary language/u,
      ],
      [
        "primary language without content",
        { ...baseDraft(), primaryLang: "de" },
        /primary language "de"/u,
      ],
      [
        "partial question translation",
        {
          ...baseDraft(),
          q: { text: { ro: "Întrebare", en: "Question" } },
        },
        /"en" translation must include/u,
      ],
      [
        "partial answer translation",
        {
          ...baseDraft(),
          q: { text: { ro: "Întrebare", en: "Question" } },
          ans: {
            a: { text: { ro: "Răspuns A", en: "Answer A" } },
            b: { text: { ro: "Răspuns B" } },
          },
        },
        /"en" translation must include/u,
      ],
      [
        "translation with only answer text",
        {
          ...baseDraft(),
          ans: {
            a: { text: { ro: "Răspuns A", en: "Answer A" } },
            b: { text: { ro: "Răspuns B" } },
          },
        },
        /"en" translation must include/u,
      ],
      [
        "empty answer",
        { ...baseDraft(), ans: { a: { text: { ro: "A" } }, b: { text: {} } } },
        /Answer "b" needs/u,
      ],
      [
        "non-string text",
        {
          ...baseDraft(),
          q: { text: { ro: 42 } },
        },
        /must be a string/u,
      ],
      [
        "unknown language",
        {
          ...baseDraft(),
          q: { text: { fr: "Bonjour" } },
        },
        /unsupported language/u,
      ],
      [
        "non-blob image",
        {
          ...baseDraft(),
          q: { text: { ro: "x" }, image: "nope" },
        },
        /image must be a Blob/u,
      ],
      [
        "missing answers record",
        { ...baseDraft(), ans: undefined },
        /answers record/u,
      ],
      [
        "blank answer key",
        {
          ...baseDraft(),
          ans: { "": { text: { ro: "A" } }, b: { text: { ro: "B" } } },
        },
        /Answer keys must not be empty/u,
      ],
      [
        "multi-character answer key",
        {
          ...baseDraft(),
          ans: { aa: { text: { ro: "A" } }, b: { text: { ro: "B" } } },
        },
        /single character/u,
      ],
    ];

    const unrejected = cases.flatMap(([label, draft, message]) => {
      try {
        validateDraft(Object.assign(baseDraft(), draft));
        return [`${label}: did not throw`];
      } catch (error) {
        const thrown = error instanceof Error ? error.message : String(error);
        return message.test(thrown)
          ? []
          : [`${label}: ${thrown} does not match ${message.source}`];
      }
    });

    expect(unrejected).toStrictEqual([]);
  });
});

describe(storedFromDraft, () => {
  it("stores the primary language and complete translations only", () => {
    const image = new Blob(["image"], { type: "image/png" });
    const draft: CustomQuestionDraft = {
      categoria: "a",
      correct: ["a", "c"],
      primaryLang: "ro",
      q: { text: { ro: "Întrebare", en: "Question", de: "Frage" }, image },
      ans: {
        a: { text: { ro: "Răspuns A", en: "Answer A" }, image },
        b: { text: { ro: "Răspuns B", en: "Answer B" } },
        c: { text: { ro: "Răspuns C", en: "Answer C" } },
      },
    };

    const stored = storedFromDraft({
      id: "a-custom-1",
      draft,
      createdAt: 1000,
      updatedAt: 2000,
      mediaIds: new Map([[image, IMAGE]]),
    });

    expect({
      languages: Object.keys(stored.content),
      primaryLang: stored.primaryLang,
      id: stored.id,
      categoria: stored.categoria,
      v: stored.v,
      createdAt: stored.createdAt,
      updatedAt: stored.updatedAt,
      ro: stored.content.ro?.q,
      en: stored.content.en?.q,
      de: stored.content.de,
      hu: stored.content.hu,
      enAnswers: stored.content.en?.ans,
    }).toStrictEqual({
      languages: ["ro", "en"],
      primaryLang: "ro",
      id: "a-custom-1",
      categoria: "a",
      v: "ac",
      createdAt: 1000,
      updatedAt: 2000,
      ro: { text: "Întrebare", imageId: IMAGE },
      en: { text: "Question", imageId: IMAGE },
      de: undefined,
      hu: undefined,
      enAnswers: {
        a: { text: "Answer A", imageId: IMAGE },
        b: { text: "Answer B" },
        c: { text: "Answer C" },
      },
    });
  });

  it("uses an explicit primary language and leaves translations absent", () => {
    const draft: CustomQuestionDraft = {
      ...baseDraft(),
      primaryLang: "de",
      q: { text: { de: "Frage" } },
      ans: {
        a: { text: { de: "Antwort A" } },
        b: { text: { de: "Antwort B" } },
      },
    };

    const stored = storedFromDraft({
      id: "a-custom-2",
      draft,
      createdAt: 1000,
      updatedAt: 2000,
      mediaIds: new Map(),
    });

    expect({
      primaryLang: stored.primaryLang,
      languages: Object.keys(stored.content),
    }).toStrictEqual({ primaryLang: "de", languages: ["de"] });
  });
});

describe("row mapping", () => {
  it("writes the joined correct keys into the question row", () => {
    expect(questionRow(storedFixture())).toStrictEqual({
      categoria: "a",
      primaryLang: "ro",
      correct: "a",
      createdAt: 1000,
      updatedAt: 2000,
    });
  });

  it("maps language content to a content row and back", () => {
    const stored = storedFixture();
    const content = stored.content.ro;
    if (content === undefined) {
      throw new Error("expected Romanian content");
    }
    const rowId = customContentRowId(stored.id, "ro");

    const row = contentRow(stored.id, "ro", content);

    expect(row).toStrictEqual({
      questionId: "a-custom-1",
      lang: "ro",
      text: "Întrebare",
      answers: {
        a: { text: "Răspuns A", imageId: null },
        b: { text: "Răspuns B", imageId: null },
      },
      search: "intrebare raspuns a raspuns b",
      imageId: null,
      correct: "a",
    });
    expect(contentFromRow(rowId, row)).toStrictEqual({
      questionId: "a-custom-1",
      lang: "ro",
      content,
    });
    expect(contentSearchText(content)).toBe("intrebare raspuns a raspuns b");
  });

  it("decodes a question row", () => {
    expect(metaFromRow(questionRow(storedFixture()))).toStrictEqual({
      categoria: "a",
      primaryLang: "ro",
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
    ).toStrictEqual({});
  });
});

describe(toQuizQuestion, () => {
  const deImage = mediaId("b");
  const roImage = mediaId("c");
  const question: StoredCustomQuestion = {
    id: "a-custom-1",
    categoria: "a",
    primaryLang: "ro",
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
    expect(at("de", "q")).toStrictEqual({
      text: { de: "Frage" },
      imageId: deImage,
    });
    expect(at("hu", "q")).toStrictEqual({
      text: { hu: "Kérdés" },
    });
  });

  it("falls back to ro, then to any other language", () => {
    expect(at("en", "q")).toStrictEqual({
      text: { en: "Întrebare" },
      imageId: roImage,
    });
    expect(at("en", "a")).toStrictEqual({
      text: { en: "Răspuns A" },
      imageId: roImage,
    });

    const onlyHungarian: StoredCustomQuestion = {
      ...question,
      primaryLang: "hu",
      content: {
        hu: { q: { text: "Kérdés" }, ans: { a: { text: "Válasz A" } } },
      },
    };
    expect(toQuizQuestion(onlyHungarian, "en").q).toStrictEqual({
      text: { en: "Kérdés" },
    });
  });

  it("renders a whole question in the primary language instead of mixing items", () => {
    const partial: StoredCustomQuestion = {
      ...question,
      primaryLang: "ro",
      content: {
        ro: {
          q: { text: "Întrebare", imageId: roImage },
          ans: { a: { text: "Răspuns A" } },
        },
        de: {
          q: { text: "Frage" },
          ans: { a: { text: "" } },
        },
      },
    };

    const converted = toQuizQuestion(partial, "de");

    expect(converted.q).toStrictEqual({
      text: { de: "Întrebare" },
      imageId: roImage,
    });
    expect(converted.ans.a).toStrictEqual({ text: { de: "Răspuns A" } });
  });

  it("uses a complete translation for every item", () => {
    const translated: StoredCustomQuestion = {
      ...question,
      primaryLang: "ro",
      content: {
        ro: {
          q: { text: "Întrebare", imageId: roImage },
          ans: { a: { text: "Răspuns A" } },
        },
        de: {
          q: { text: "Frage", imageId: deImage },
          ans: { a: { text: "Antwort A" } },
        },
      },
    };

    const converted = toQuizQuestion(translated, "de");

    expect(converted.q).toStrictEqual({
      text: { de: "Frage" },
      imageId: deImage,
    });
    expect(converted.ans.a).toStrictEqual({ text: { de: "Antwort A" } });
  });

  it("returns empty text when no language carries content", () => {
    const empty: StoredCustomQuestion = { ...question, content: {} };
    expect(toQuizQuestion(empty, "en")).toStrictEqual({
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

    expect(Object.keys(converted.ans)).toStrictEqual(["a", "b"]);
    expect(converted.v).toBe("ac");
  });

  it("applies a built-in edit only to languages it contains", () => {
    const builtIn: Category = {
      id: "b-1",
      q: "Original",
      ans: { a: "Yes", b: "No" },
      v: "a",
    };
    const edit: StoredCustomQuestion = {
      id: "b-1",
      categoria: "b",
      primaryLang: "ro",
      v: "a",
      createdAt: 1000,
      updatedAt: 2000,
      content: {
        ro: {
          q: { text: "Editat" },
          ans: { a: { text: "Da" }, b: { text: "Nu" } },
          correct: "b",
        },
      },
    };

    expect(toQuizQuestion(edit, "ro").v).toBe("b");
    expect(mergedBuiltInQuestion(builtIn, edit, "ro").v).toBe("b");
    expect(mergedBuiltInQuestion(builtIn, edit, "en")).toBe(builtIn);
  });
});

describe(primaryLanguageOfContent, () => {
  it("prefers Romanian, then the first language with content", () => {
    expect(
      primaryLanguageOfContent({
        ro: { q: { text: "Întrebare" }, ans: {} },
        en: { q: { text: "Question" }, ans: {} },
      })
    ).toBe("ro");
    expect(
      primaryLanguageOfContent({
        en: { q: { text: "Question" }, ans: {} },
        hu: { q: { text: "Kérdés" }, ans: {} },
      })
    ).toBe("en");
    expect(
      primaryLanguageOfContent({
        hu: { q: { text: "Kérdés" }, ans: {} },
      })
    ).toBe("hu");
  });

  it("falls back to an image-only question, then to Romanian", () => {
    expect(
      primaryLanguageOfContent({
        de: { q: { text: "", imageId: IMAGE }, ans: {} },
      })
    ).toBe("de");
    expect(primaryLanguageOfContent({})).toBe("ro");
  });
});

describe(draftFromStored, () => {
  it("keeps the primary language and only complete translations", async () => {
    const question: StoredCustomQuestion = {
      id: "a-custom-1",
      categoria: "a",
      primaryLang: "ro",
      v: "a",
      createdAt: 1000,
      updatedAt: 2000,
      content: {
        ro: {
          q: { text: "Întrebare" },
          ans: { a: { text: "Răspuns A" }, b: { text: "Răspuns B" } },
        },
        en: {
          q: { text: "Question" },
          ans: { a: { text: "Answer A" } },
        },
        hu: {
          q: { text: "Kérdés" },
          ans: { a: { text: "Válasz A" }, b: { text: "Válasz B" } },
        },
      },
    };

    const draft = await draftFromStored(question);

    expect({
      primaryLang: draft.primaryLang,
      languages: Object.keys(draft.q.text),
    }).toStrictEqual({ primaryLang: "ro", languages: ["ro", "hu"] });
  });
});
