import { Result } from "effect";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vite-plus/test";

import { isRecord } from "./types.ts";
import type { CustomQuestionDraft } from "./types.ts";
import {
  QUESTION_SET_FORMAT,
  QUESTION_SET_MAX_BYTES,
  QUESTION_SET_VERSION,
  buildQuestionSetZip,
  parseQuestionSetZip,
  parseQuestionSetZipResult,
} from "./zip.ts";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const pngBytes = Uint8Array.from(
  atob(PNG_BASE64),
  (character) => character.codePointAt(0) ?? 0
);

const png = (type = "image/png"): Blob => new Blob([pngBytes], { type });

const bytesOf = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await blob.arrayBuffer());

const CUSTOM_CATEGORY_ID = "01j8z6m8c9x4q2v7w3t5y6b1n0";
const EMPTY_CATEGORY_ID = "01j8z6m8c9x4q2v7w3t5y6b1n1";

const makeDraft = (): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: {
    text: { ro: "Întrebare", en: "Question", de: "Frage", hu: "Kérdés" },
    image: png(),
  },
  ans: {
    a: { text: { ro: "Da", en: "Yes", de: "Ja", hu: "Igen" }, image: png() },
    b: { text: { ro: "Nu", en: "No", de: "Nein", hu: "Nem" } },
  },
});

interface ContentFixture {
  text?: Record<string, string>;
  image?: string;
}

interface QuestionFixture {
  categoryId?: string;
  categoria?: string;
  category?: string;
  primaryLang?: string;
  primaryLanguage?: string;
  v?: string;
  correct?: string[];
  q?: ContentFixture;
  question?: ContentFixture;
  ans?: Record<string, ContentFixture>;
  answers?: Record<string, ContentFixture>;
  id?: string;
  createdAt?: number;
  updatedAt?: number;
}

interface CategoryFixture {
  id: string;
  labels: Record<string, string>;
}

interface QuestionSetFixture {
  format: string;
  version: number;
  categories?: CategoryFixture[];
  questions: QuestionFixture[];
  edits?: QuestionFixture[];
  builtins?: unknown[];
}

const makeQuestion = (overrides: QuestionFixture = {}): QuestionFixture => ({
  categoryId: "a",
  primaryLang: "en",
  v: "a",
  q: { text: { en: "Question" } },
  ans: {
    a: { text: { en: "Yes" } },
    b: { text: { en: "No" } },
  },
  ...overrides,
});

const encode = (
  document: unknown,
  extra: Record<string, Uint8Array> = {}
): Uint8Array =>
  zipSync({ "set.json": strToU8(JSON.stringify(document)), ...extra });

const encodeQuestions = (
  questions: unknown[],
  extra: Record<string, Uint8Array> = {},
  categories: unknown[] = []
): Uint8Array =>
  encode(
    {
      format: QUESTION_SET_FORMAT,
      version: 2,
      categories,
      questions,
    },
    extra
  );

const encodeV1 = (
  questions: unknown[],
  extra: Record<string, Uint8Array> = {}
): Uint8Array =>
  encode({ format: QUESTION_SET_FORMAT, version: 1, questions }, extra);

const encodeV3 = (
  questions: unknown[],
  edits: unknown[] = [],
  categories: unknown[] = [],
  extra: Record<string, Uint8Array> = {}
): Uint8Array =>
  encode(
    {
      format: QUESTION_SET_FORMAT,
      version: 3,
      categories,
      questions,
      edits,
    },
    extra
  );

interface V3Content {
  text: Record<string, string>;
  image?: string;
}

interface V3QuestionOverrides {
  category?: string;
  primaryLanguage?: string;
  correct?: string[];
  question?: V3Content;
  answers?: Record<string, V3Content>;
}

interface V3EditOverrides extends V3QuestionOverrides {
  id?: string;
  updatedAt?: number;
}

const v3Question = (overrides: V3QuestionOverrides = {}) => ({
  category: "a",
  primaryLanguage: "en",
  correct: ["a"],
  question: { text: { en: "Question" } },
  answers: {
    a: { text: { en: "Yes" } },
    b: { text: { en: "No" } },
  },
  ...overrides,
});

const v3Edit = (overrides: V3EditOverrides = {}) => ({
  id: "b-1",
  category: "b",
  updatedAt: 1_760_000_000_000,
  primaryLanguage: "en",
  correct: ["a"],
  question: { text: { en: "Edited question" } },
  answers: {
    a: { text: { en: "Yes" } },
    b: { text: { en: "No" } },
  },
  ...overrides,
});

const encodeV3Builtins = (
  builtins: unknown[],
  extra: Record<string, Uint8Array> = {}
): Uint8Array =>
  encode(
    {
      format: QUESTION_SET_FORMAT,
      version: 3,
      categories: [],
      questions: [],
      edits: [],
      builtins,
    },
    extra
  );

interface V3BuiltinLanguageOverride {
  correct?: string[];
  question?: { text: string; image?: string };
  answers?: Record<string, { text: string; image?: string }>;
}

interface V3BuiltinOverrides {
  id?: string;
  category?: string;
  image?: string;
  languages?: Partial<
    Record<"ro" | "en" | "de" | "hu", V3BuiltinLanguageOverride>
  >;
}

const v3Builtin = (overrides: V3BuiltinOverrides = {}) => ({
  id: "b-1",
  category: "b",
  languages: {
    ro: {
      correct: ["a"],
      question: { text: "Întrebare" },
      answers: { a: { text: "Da" }, b: { text: "Nu" } },
    },
    en: {
      correct: ["b"],
      question: { text: "Question" },
      answers: { a: { text: "Yes" }, b: { text: "No" } },
    },
  },
  ...overrides,
});

const isQuestionSetFixture = (value: unknown): value is QuestionSetFixture =>
  isRecord(value) &&
  typeof value.format === "string" &&
  typeof value.version === "number" &&
  Array.isArray(value.questions);

const readSet = (bytes: Uint8Array): QuestionSetFixture => {
  const parsed: unknown = JSON.parse(strFromU8(unzipSync(bytes)["set.json"]));
  if (!isQuestionSetFixture(parsed)) {
    throw new Error("expected a question set in the archive");
  }
  return parsed;
};

const expectedBlob = (value: Blob | undefined): Blob => {
  if (value === undefined) {
    throw new Error("expected a stored image");
  }
  return value;
};

const zipBytes = async (
  drafts: readonly CustomQuestionDraft[],
  categories: readonly {
    id: string;
    labels: Record<string, string>;
    builtIn: boolean;
  }[] = [],
  edits: readonly {
    id: string;
    draft: CustomQuestionDraft;
    updatedAt?: number;
  }[] = []
): Promise<Uint8Array> => {
  const blob = await buildQuestionSetZip(drafts, categories, edits);
  return new Uint8Array(await blob.arrayBuffer());
};

describe(buildQuestionSetZip, () => {
  it("emits a readable v3 document with categories and primary languages", async () => {
    const archive = await zipBytes([makeDraft()]);

    expect(readSet(archive)).toStrictEqual({
      format: "first-principles-question-set",
      version: 3,
      categories: [],
      questions: [
        {
          category: "a",
          primaryLanguage: "ro",
          correct: ["a"],
          question: {
            text: {
              ro: "Întrebare",
              en: "Question",
              de: "Frage",
              hu: "Kérdés",
            },
            image: "images/1.png",
          },
          answers: {
            a: {
              text: { ro: "Da", en: "Yes", de: "Ja", hu: "Igen" },
              image: "images/1.png",
            },
            b: { text: { ro: "Nu", en: "No", de: "Nein", hu: "Nem" } },
          },
        },
      ],
      edits: [],
      builtins: [],
    });
  });

  it("exports all categories, including built-ins and empty ones", async () => {
    const draft = makeDraft();
    draft.categoria = CUSTOM_CATEGORY_ID;
    draft.primaryLang = "ro";
    draft.q = { text: { ro: "Care este viteza?" } };
    draft.ans = {
      a: { text: { ro: "50 km/h" } },
      b: { text: { ro: "90 km/h" } },
    };
    const categories = [
      { id: "a", labels: { ro: "Semne" }, builtIn: true },
      {
        id: CUSTOM_CATEGORY_ID,
        labels: { ro: "Legislație nouă", en: "New legislation", de: "  " },
        builtIn: false,
      },
      {
        id: EMPTY_CATEGORY_ID,
        labels: { ro: "Goală" },
        builtIn: false,
      },
    ];

    const set = readSet(await zipBytes([draft], categories));

    expect(set.categories).toStrictEqual([
      { id: "a", labels: { ro: "Semne" } },
      {
        id: CUSTOM_CATEGORY_ID,
        labels: { ro: "Legislație nouă", en: "New legislation" },
      },
      { id: EMPTY_CATEGORY_ID, labels: { ro: "Goală" } },
    ]);
    expect(set.questions[0]).toMatchObject({
      category: CUSTOM_CATEGORY_ID,
      primaryLanguage: "ro",
    });
    expect(set.questions[0]?.question).toStrictEqual({
      text: { ro: "Care este viteza?" },
    });
  });

  it("exports built-in edits with ids and timestamps", async () => {
    const editDraft: CustomQuestionDraft = {
      categoria: "a",
      primaryLang: "ro",
      correct: ["a"],
      q: { text: { ro: "Întrebare editată" } },
      ans: {
        a: { text: { ro: "Da" } },
        b: { text: { ro: "Nu" } },
      },
    };
    const set = readSet(
      await zipBytes(
        [],
        [],
        [{ id: "a-1", draft: editDraft, updatedAt: 1_760_000_000_000 }]
      )
    );

    expect(set.edits).toStrictEqual([
      {
        id: "a-1",
        updatedAt: 1_760_000_000_000,
        category: "a",
        primaryLanguage: "ro",
        correct: ["a"],
        question: { text: { ro: "Întrebare editată" } },
        answers: {
          a: { text: { ro: "Da" } },
          b: { text: { ro: "Nu" } },
        },
      },
    ]);
  });

  it("rejects an empty export", async () => {
    await expect(buildQuestionSetZip([])).rejects.toThrow(
      "no questions or edits"
    );
  });

  it("uses deterministic image names for the same drafts", async () => {
    const first = await zipBytes([makeDraft()]);
    const second = await zipBytes([makeDraft()]);

    expect(Object.keys(unzipSync(first)).toSorted()).toStrictEqual([
      "images/1.png",
      "set.json",
    ]);
    expect(Object.keys(unzipSync(second)).toSorted()).toStrictEqual(
      Object.keys(unzipSync(first)).toSorted()
    );
    expect(strFromU8(unzipSync(first)["set.json"])).toBe(
      strFromU8(unzipSync(second)["set.json"])
    );
    expect(first).toStrictEqual(second);
  });

  it("derives the extension from the blob mime", async () => {
    const extensions = {
      "image/jpeg": "jpg",
      "image/jpg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
      "image/svg+xml": "svg",
      "image/avif": "avif",
    };
    const checked = await Promise.all(
      Object.entries(extensions).map(async ([mime, extension]) => {
        const draft = makeDraft();
        draft.q = { text: { en: "Question" }, image: png(mime) };
        const archive = await zipBytes([draft]);
        return {
          extension,
          files: Object.keys(unzipSync(archive)),
        };
      })
    );
    const mismatches = checked.filter(
      ({ extension, files }) => !files.includes(`images/1.${extension}`)
    );

    expect(mismatches).toStrictEqual([]);
  });

  it("rejects an unsupported image mime", async () => {
    const draft = makeDraft();
    draft.q = { text: { en: "Question" }, image: png("image/bmp") };
    await expect(buildQuestionSetZip([draft])).rejects.toThrow(
      "Unsupported image format"
    );
  });

  it("writes identical bytes once across questions, answers, and built-ins", async () => {
    const draft = makeDraft();
    draft.ans = {
      a: { text: { en: "Yes" }, image: png() },
      b: { text: { en: "No" } },
    };
    const archive = await buildQuestionSetZip(
      [draft],
      [],
      [],
      [
        {
          id: "b-1",
          categoria: "b",
          image: png(),
          languages: {
            en: {
              correct: ["a"],
              question: { text: { en: "Question" } },
              answers: {
                a: { text: { en: "Yes" }, image: png() },
                b: { text: { en: "No" } },
              },
            },
          },
        },
      ]
    );
    const bytes = new Uint8Array(await archive.arrayBuffer());
    const files = unzipSync(bytes);
    const set = readSet(bytes);
    const imageEntries = Object.keys(files).filter((name) =>
      name.startsWith("images/")
    );

    expect(imageEntries).toStrictEqual(["images/1.png"]);
    expect(set.questions[0]?.question?.image).toBe("images/1.png");
    expect(set.questions[0]?.answers?.a?.image).toBe("images/1.png");
    expect(set.builtins?.[0]).toMatchObject({ image: "images/1.png" });
    expect(files["images/1.png"]).toStrictEqual(pngBytes);
  });

  it("keeps different bytes in separate entries and preserves each payload", async () => {
    const otherBytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
    const draft = makeDraft();
    draft.q = {
      text: { en: "Question" },
      image: new Blob([pngBytes], { type: "image/png" }),
    };
    draft.ans = {
      a: {
        text: { en: "Yes" },
        image: new Blob([otherBytes], { type: "image/jpeg" }),
      },
      b: { text: { en: "No" } },
    };
    const archive = await buildQuestionSetZip([draft]);
    const bytes = new Uint8Array(await archive.arrayBuffer());
    const files = unzipSync(bytes);
    const set = readSet(bytes);

    expect(
      Object.keys(files)
        .filter((name) => name.startsWith("images/"))
        .toSorted()
    ).toStrictEqual(["images/1.png", "images/2.jpg"]);
    expect(set.questions[0]?.question?.image).toBe("images/1.png");
    expect(set.questions[0]?.answers?.a?.image).toBe("images/2.jpg");
    expect(files["images/1.png"]).toStrictEqual(pngBytes);
    expect(files["images/2.jpg"]).toStrictEqual(otherBytes);
  });

  it("reads each blob once when it is referenced more than once", async () => {
    const shared = png();
    const original = shared.arrayBuffer.bind(shared);
    let reads = 0;
    shared.arrayBuffer = async () => {
      reads += 1;
      return await original();
    };
    const draft = makeDraft();
    draft.q = { text: { en: "Question" }, image: shared };
    draft.ans = {
      a: { text: { en: "Yes" }, image: shared },
      b: { text: { en: "No" }, image: shared },
    };

    await buildQuestionSetZip([draft]);

    expect(reads).toBe(1);
  });

  it("round-trips a shared image with identical bytes", async () => {
    const archive = await buildQuestionSetZip([makeDraft()]);
    const parsed = parseQuestionSetZip(
      new Uint8Array(await archive.arrayBuffer())
    );
    const [draft] = parsed.drafts;

    await expect(bytesOf(expectedBlob(draft.q.image))).resolves.toStrictEqual(
      pngBytes
    );
    await expect(
      bytesOf(expectedBlob(draft.ans.a.image))
    ).resolves.toStrictEqual(pngBytes);
  });
});

describe(parseQuestionSetZip, () => {
  it("round-trips a v3 custom category and primary languages", async () => {
    const draft = makeDraft();
    draft.categoria = CUSTOM_CATEGORY_ID;
    draft.primaryLang = "ro";
    draft.q = {
      text: {
        ro: "Care este viteza maximă?",
        en: "What is the maximum speed?",
      },
      image: png(),
    };
    draft.ans = {
      a: { text: { ro: "50 km/h", en: "50 km/h" }, image: png() },
      b: { text: { ro: "90 km/h", en: "90 km/h" } },
    };
    const categories = [
      {
        id: CUSTOM_CATEGORY_ID,
        labels: { ro: "Legislație nouă", en: "New legislation" },
        builtIn: false,
      },
    ];

    const parsed = parseQuestionSetZip(await zipBytes([draft], categories));

    expect(parsed.version).toBe(3);
    expect(parsed.categories).toStrictEqual([
      {
        id: CUSTOM_CATEGORY_ID,
        labels: { ro: "Legislație nouă", en: "New legislation" },
      },
    ]);
    expect(
      parsed.drafts.map((entry) => ({
        categoria: entry.categoria,
        primaryLang: entry.primaryLang,
        correct: entry.correct,
        q: { text: entry.q.text, image: entry.q.image?.type },
        ans: {
          a: { text: entry.ans.a.text, image: entry.ans.a.image?.type },
          b: { text: entry.ans.b.text, image: entry.ans.b.image },
        },
      }))
    ).toStrictEqual([
      {
        categoria: CUSTOM_CATEGORY_ID,
        primaryLang: "ro",
        correct: ["a"],
        q: {
          text: {
            ro: "Care este viteza maximă?",
            en: "What is the maximum speed?",
          },
          image: "image/png",
        },
        ans: {
          a: {
            text: { ro: "50 km/h", en: "50 km/h" },
            image: "image/png",
          },
          b: {
            text: { ro: "90 km/h", en: "90 km/h" },
            image: undefined,
          },
        },
      },
    ]);

    const [first] = parsed.drafts;
    await expect(bytesOf(expectedBlob(first.q.image))).resolves.toStrictEqual(
      pngBytes
    );
  });

  it("imports a hand-built v2 zip without images", () => {
    const { drafts } = parseQuestionSetZip(
      encodeQuestions([
        {
          categoryId: "b",
          primaryLang: "en",
          v: "b",
          q: { text: { en: "Cats?" } },
          ans: { a: { text: { en: "Maybe" } }, b: { text: { en: "Yes" } } },
        },
      ])
    );

    expect(drafts).toStrictEqual([
      {
        categoria: "b",
        primaryLang: "en",
        correct: ["b"],
        q: { text: { en: "Cats?" } },
        ans: { a: { text: { en: "Maybe" } }, b: { text: { en: "Yes" } } },
      },
    ]);
  });

  it("accepts a v1 archive and infers its primary languages", () => {
    const { version, categories, drafts } = parseQuestionSetZip(
      encodeV1([
        {
          categoria: "a",
          v: "a",
          q: { text: { en: "Question" } },
          ans: {
            a: { text: { en: "Yes" } },
            b: { text: { en: "No" } },
          },
        },
      ])
    );

    expect(version).toBe(1);
    expect(categories).toStrictEqual([]);
    expect(drafts[0]?.categoria).toBe("a");
    expect(drafts[0]?.primaryLang).toBe("en");
  });

  it("imports the v1 shape the old page exported", () => {
    const archive = encodeV1(
      [
        {
          id: "1712345678901",
          createdAt: 1_712_345_678_901,
          categoria: "a",
          v: "a,c",
          q: {
            text: { ro: "Ce este?", en: "What is it?" },
            image: "images/question-1.png",
          },
          ans: {
            a: {
              text: { en: "One" },
              image: "images/question-1-answer-a.webp",
            },
            b: { text: { en: "Two" } },
            c: { text: { en: "Three" } },
          },
        },
      ],
      {
        "images/question-1.png": pngBytes,
        "images/question-1-answer-a.webp": pngBytes,
      }
    );

    const { drafts } = parseQuestionSetZip(archive);

    expect(
      drafts.map((draft) => ({
        categoria: draft.categoria,
        primaryLang: draft.primaryLang,
        correct: draft.correct,
        qImage: draft.q.image?.type,
        aImage: draft.ans.a.image?.type,
        cText: draft.ans.c.text,
      }))
    ).toStrictEqual([
      {
        categoria: "a",
        primaryLang: "ro",
        correct: ["a", "c"],
        qImage: "image/png",
        aImage: "image/webp",
        cText: { en: "Three" },
      },
    ]);
  });

  it("accepts every supported image extension", () => {
    const mimes = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      gif: "image/gif",
      svg: "image/svg+xml",
      avif: "image/avif",
    };
    const parsed = Object.entries(mimes).map(([extension, mime]) => {
      const path = `images/1-q.${extension}`;
      const { drafts } = parseQuestionSetZip(
        encodeQuestions(
          [makeQuestion({ q: { text: { en: "Question" }, image: path } })],
          {
            [path]: pngBytes,
          }
        )
      );
      return { mime, type: drafts[0].q.image?.type };
    });

    expect(parsed).toStrictEqual(
      Object.entries(mimes).map(([, mime]) => ({ mime, type: mime }))
    );
  });

  it("imports image-only content", () => {
    const path = "images/1-q.png";
    const { drafts } = parseQuestionSetZip(
      encodeQuestions(
        [
          makeQuestion({
            q: { text: {}, image: path },
            ans: {
              a: { text: {}, image: path },
              b: { text: { en: "No" } },
            },
          }),
        ],
        { [path]: pngBytes }
      )
    );
    expect(drafts[0].q.text).toStrictEqual({});
    expect(drafts[0].q.image).toBeDefined();
    expect(drafts[0].ans.a.image).toBeDefined();
  });

  it("rejects a v2 question whose category is not defined in the set", () => {
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions([makeQuestion({ categoryId: CUSTOM_CATEGORY_ID })])
      )
    ).toThrow("is not defined in this set");
  });

  it("accepts v2 questions for built-in categories without exporting their definitions", () => {
    const { drafts } = parseQuestionSetZip(
      encodeQuestions([makeQuestion({ categoryId: "a" })])
    );

    expect(drafts[0]?.categoria).toBe("a");
  });

  it("rejects a zip without set.json", () => {
    expect(() =>
      parseQuestionSetZip(zipSync({ "images/1-q.png": pngBytes }))
    ).toThrow("Missing set.json");
  });

  it("rejects an unsupported format", () => {
    expect(() =>
      parseQuestionSetZip(
        encode({
          format: "other-set",
          version: QUESTION_SET_VERSION,
          questions: [makeQuestion()],
        })
      )
    ).toThrow("Unsupported question set");
  });

  it("rejects an unsupported version", () => {
    expect(() =>
      parseQuestionSetZip(
        encode({
          format: QUESTION_SET_FORMAT,
          version: 4,
          questions: [makeQuestion()],
        })
      )
    ).toThrow("Unsupported question set");
  });

  it("rejects an oversized set before unpacking", () => {
    expect(() =>
      parseQuestionSetZip(new Uint8Array(QUESTION_SET_MAX_BYTES + 1))
    ).toThrow("Question set is too large");
  });

  it("rejects an empty question list", () => {
    expect(() => parseQuestionSetZip(encodeQuestions([]))).toThrow(
      "Question set has no questions"
    );
  });

  it("rejects a path traversal image", () => {
    const path = "images/../evil.png";
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions(
          [makeQuestion({ q: { text: { en: "Question" }, image: path } })],
          {
            [path]: pngBytes,
          }
        )
      )
    ).toThrow("Invalid image path");
  });

  it("rejects a backslash image path", () => {
    const path = "images\\evil.png";
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions(
          [makeQuestion({ q: { text: { en: "Question" }, image: path } })],
          {
            [path]: pngBytes,
          }
        )
      )
    ).toThrow("Invalid image path");
  });

  it("rejects an image outside the images directory", () => {
    const path = "other/1-q.png";
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions(
          [makeQuestion({ q: { text: { en: "Question" }, image: path } })],
          {
            [path]: pngBytes,
          }
        )
      )
    ).toThrow("Invalid image path");
  });

  it("rejects an unsupported image extension", () => {
    const path = "images/1-q.bmp";
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions(
          [makeQuestion({ q: { text: { en: "Question" }, image: path } })],
          {
            [path]: pngBytes,
          }
        )
      )
    ).toThrow("Unsupported image format");
  });

  it("rejects an image path with no file in the archive", () => {
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions([
          makeQuestion({
            q: { text: { en: "Question" }, image: "images/1-q.png" },
          }),
        ])
      )
    ).toThrow("Missing image file");
  });

  it("rejects content with neither text nor an image", () => {
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions([makeQuestion({ q: { text: { en: "   " } } })])
      )
    ).toThrow("Empty content");
  });

  it("rejects an unknown language", () => {
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions([makeQuestion({ q: { text: { fr: "Bonjour" } } })])
      )
    ).toThrow("Invalid translation");
  });

  it("rejects a correct key that is not among the answers", () => {
    expect(() =>
      parseQuestionSetZip(encodeQuestions([makeQuestion({ v: "c" })]))
    ).toThrow("Invalid correct answers");
  });

  it("rejects answer keys outside a-t", () => {
    expect(() =>
      parseQuestionSetZip(
        encodeQuestions([
          makeQuestion({
            v: "u",
            ans: {
              a: { text: { en: "Yes" } },
              u: { text: { en: "No" } },
            },
          }),
        ])
      )
    ).toThrow("Invalid answer key");
  });

  it("parses a readable v3 question and built-in edit", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([v3Question()], [v3Edit()])
    );

    expect(Result.isSuccess(result)).toBeTruthy();
    if (Result.isFailure(result)) {
      return;
    }
    expect(result.success.version).toBe(3);
    expect(result.success.drafts).toStrictEqual([
      {
        categoria: "a",
        primaryLang: "en",
        correct: ["a"],
        q: { text: { en: "Question" } },
        ans: {
          a: { text: { en: "Yes" } },
          b: { text: { en: "No" } },
        },
      },
    ]);
    expect(result.success.edits).toStrictEqual([
      {
        id: "b-1",
        updatedAt: 1_760_000_000_000,
        draft: {
          id: "b-1",
          categoria: "b",
          primaryLang: "en",
          correct: ["a"],
          q: { text: { en: "Edited question" } },
          ans: {
            a: { text: { en: "Yes" } },
            b: { text: { en: "No" } },
          },
        },
      },
    ]);
  });

  it("parses v3 images and custom categories", () => {
    const path = "images/1-q.png";
    const category = {
      id: CUSTOM_CATEGORY_ID,
      labels: { ro: "Legislație" },
    };
    const result = parseQuestionSetZipResult(
      encodeV3(
        [
          v3Question({
            category: CUSTOM_CATEGORY_ID,
            question: { text: { en: "Question" }, image: path },
          }),
        ],
        [],
        [category],
        { [path]: pngBytes }
      )
    );

    expect(Result.isSuccess(result)).toBeTruthy();
    if (Result.isFailure(result)) {
      return;
    }
    expect(result.success.categories).toStrictEqual([category]);
    expect(result.success.drafts[0]?.q.image?.type).toBe("image/png");
  });

  it("imports a v3 archive whose references share one image path", () => {
    const path = "images/1.png";
    const result = parseQuestionSetZipResult(
      encodeV3(
        [
          v3Question({
            question: { text: { en: "Question" }, image: path },
            answers: {
              a: { text: { en: "Yes" }, image: path },
              b: { text: { en: "No" }, image: path },
            },
          }),
        ],
        [],
        [],
        { [path]: pngBytes }
      )
    );

    expect(Result.isSuccess(result)).toBeTruthy();
    if (Result.isFailure(result)) {
      return;
    }
    const [draft] = result.success.drafts;
    expect(draft?.q.image?.type).toBe("image/png");
    expect(draft?.ans.a.image?.type).toBe("image/png");
    expect(draft?.ans.b.image?.type).toBe("image/png");
  });

  it("parses v3 built-in questions with per-language content", () => {
    const result = parseQuestionSetZipResult(encodeV3Builtins([v3Builtin()]));

    expect(Result.isSuccess(result)).toBeTruthy();
    if (Result.isFailure(result)) {
      return;
    }
    expect(result.success.builtins).toStrictEqual([
      {
        id: "b-1",
        categoria: "b",
        languages: {
          ro: {
            correct: ["a"],
            q: { text: { ro: "Întrebare" } },
            ans: {
              a: { text: { ro: "Da" } },
              b: { text: { ro: "Nu" } },
            },
          },
          en: {
            correct: ["b"],
            q: { text: { en: "Question" } },
            ans: {
              a: { text: { en: "Yes" } },
              b: { text: { en: "No" } },
            },
          },
        },
      },
    ]);
  });

  it("rejects a built-in with a correct key that is not an answer", () => {
    const result = parseQuestionSetZipResult(
      encodeV3Builtins([
        v3Builtin({
          languages: {
            ro: {
              correct: ["c"],
              question: { text: "Întrebare" },
              answers: { a: { text: "Da" }, b: { text: "Nu" } },
            },
          },
        }),
      ])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "CORRECT_ANSWER_INVALID",
      path: "builtins[0].languages.ro.correct[0]",
    });
  });

  it("exports built-in questions with per-language content", async () => {
    const archive = await buildQuestionSetZip(
      [],
      [],
      [],
      [
        {
          id: "b-1",
          categoria: "b",
          languages: {
            ro: {
              correct: ["a"],
              question: { text: { ro: "Întrebare" } },
              answers: {
                a: { text: { ro: "Da" } },
                b: { text: { ro: "Nu" } },
              },
            },
          },
        },
      ]
    );
    const set = readSet(new Uint8Array(await archive.arrayBuffer()));

    expect(set.builtins).toStrictEqual([
      {
        id: "b-1",
        category: "b",
        languages: {
          ro: {
            correct: ["a"],
            question: { text: "Întrebare" },
            answers: { a: { text: "Da" }, b: { text: "Nu" } },
          },
        },
      },
    ]);
  });

  it("exports a built-in image with the question", async () => {
    const archive = await buildQuestionSetZip(
      [],
      [],
      [],
      [
        {
          id: "b-1",
          categoria: "b",
          image: png(),
          languages: {
            ro: {
              correct: ["a"],
              question: { text: { ro: "Întrebare" } },
              answers: {
                a: { text: { ro: "Da" } },
                b: { text: { ro: "Nu" } },
              },
            },
          },
        },
      ]
    );
    const bytes = new Uint8Array(await archive.arrayBuffer());
    const set = readSet(bytes);

    expect(set.builtins).toStrictEqual([
      expect.objectContaining({
        id: "b-1",
        image: "images/1.png",
      }),
    ]);
    expect(unzipSync(bytes)["images/1.png"]).toBeDefined();
  });

  it("parses a built-in image", () => {
    const path = "images/builtin-b-1-image.png";
    const result = parseQuestionSetZipResult(
      encodeV3Builtins([v3Builtin({ image: path })], { [path]: pngBytes })
    );

    expect(Result.isSuccess(result)).toBeTruthy();
    if (Result.isFailure(result)) {
      return;
    }
    expect(result.success.builtins[0]?.image?.type).toBe("image/png");
  });

  it("rejects a v3 set with no questions and no edits", () => {
    const result = parseQuestionSetZipResult(encodeV3([], []));

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure.map((issue) => issue.code)).toContain("SET_EMPTY");
  });

  it("returns schema paths for malformed v3 fields", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([
        v3Question({
          question: { text: { fr: "Bonjour" } },
        }),
      ])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]?.path).toBe("questions[0].question.text.fr");
    expect(result.failure[0]?.code).toBe("FIELD_UNKNOWN");
  });

  it("reports a v3 unknown category", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([v3Question({ category: CUSTOM_CATEGORY_ID })])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "CATEGORY_UNKNOWN",
      path: "questions[0].category",
    });
  });

  it("rejects an edit outside a built-in category", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([], [v3Edit({ category: CUSTOM_CATEGORY_ID })])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "EDIT_CATEGORY_INVALID",
      path: "edits[0].category",
    });
  });

  it("rejects an edit for an unknown built-in question", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([], [v3Edit({ id: "z-1" })])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "EDIT_ID_INVALID",
      path: "edits[0].id",
    });
  });

  it("rejects an edit whose category does not match its id", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([], [v3Edit({ id: "b-1", category: "a" })])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "EDIT_CATEGORY_MISMATCH",
      path: "edits[0].category",
    });
  });

  it("rejects duplicate v3 edits", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([], [v3Edit(), v3Edit()])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "EDIT_ID_DUPLICATE",
      path: "edits[1].id",
    });
  });

  it("reports a v3 answer key outside a-t", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([
        v3Question({
          correct: ["u"],
          answers: {
            a: { text: { en: "Yes" } },
            u: { text: { en: "No" } },
          },
        }),
      ])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "ANSWER_KEY_INVALID",
      path: "questions[0].answers.u",
    });
  });

  it("reports a v3 correct answer that is not among the answers", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([v3Question({ correct: ["c"] })])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "CORRECT_ANSWER_INVALID",
      path: "questions[0].correct[0]",
    });
  });

  it("reports a missing v3 image", () => {
    const result = parseQuestionSetZipResult(
      encodeV3([
        v3Question({
          question: {
            text: { en: "Question" },
            image: "images/1-q.png",
          },
        }),
      ])
    );

    expect(Result.isFailure(result)).toBeTruthy();
    if (Result.isSuccess(result)) {
      return;
    }
    expect(result.failure[0]).toMatchObject({
      code: "IMAGE_INVALID",
      path: "questions[0].question",
    });
  });
});
