import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vite-plus/test";

import type { CustomQuestionDraft } from "./types.ts";
import {
  QUESTION_SET_FORMAT,
  QUESTION_SET_MAX_BYTES,
  QUESTION_SET_VERSION,
  buildQuestionSetZip,
  parseQuestionSetZip,
} from "./zip.ts";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const pngBytes = Uint8Array.from(atob(PNG_BASE64), (character) =>
  character.charCodeAt(0)
);

const png = (type = "image/png"): Blob => new Blob([[...pngBytes]], { type });

const bytesOf = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await blob.arrayBuffer());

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

const makeQuestion = (
  overrides: Record<string, unknown> = {}
): Record<string, unknown> => ({
  categoria: "a",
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
  extra: Record<string, Uint8Array> = {}
): Uint8Array =>
  encode(
    { format: QUESTION_SET_FORMAT, version: QUESTION_SET_VERSION, questions },
    extra
  );

const readSet = (bytes: Uint8Array): Record<string, unknown> =>
  JSON.parse(strFromU8(unzipSync(bytes)["set.json"])) as Record<
    string,
    unknown
  >;

describe(buildQuestionSetZip, () => {
  it("emits the frozen question-set document", async () => {
    const archive = new Uint8Array(
      await (await buildQuestionSetZip([makeDraft()])).arrayBuffer()
    );

    expect(readSet(archive)).toEqual({
      format: "first-principles-question-set",
      version: 1,
      questions: [
        {
          categoria: "a",
          v: "a",
          q: {
            text: {
              ro: "Întrebare",
              en: "Question",
              de: "Frage",
              hu: "Kérdés",
            },
            image: "images/1-q.png",
          },
          ans: {
            a: {
              text: { ro: "Da", en: "Yes", de: "Ja", hu: "Igen" },
              image: "images/1-ans-a.png",
            },
            b: { text: { ro: "Nu", en: "No", de: "Nein", hu: "Nem" } },
          },
        },
      ],
    });
  });

  it("uses deterministic image names for the same drafts", async () => {
    const first = new Uint8Array(
      await (await buildQuestionSetZip([makeDraft()])).arrayBuffer()
    );
    const second = new Uint8Array(
      await (await buildQuestionSetZip([makeDraft()])).arrayBuffer()
    );

    expect(Object.keys(unzipSync(first)).toSorted()).toEqual([
      "images/1-ans-a.png",
      "images/1-q.png",
      "set.json",
    ]);
    expect(Object.keys(unzipSync(second)).toSorted()).toEqual(
      Object.keys(unzipSync(first)).toSorted()
    );
    expect(strFromU8(unzipSync(first)["set.json"])).toBe(
      strFromU8(unzipSync(second)["set.json"])
    );
    expect(first).toEqual(second);
  });

  it("derives the extension from the blob mime", async () => {
    const extensions: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/jpg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
      "image/svg+xml": "svg",
      "image/avif": "avif",
    };
    for (const [mime, extension] of Object.entries(extensions)) {
      const draft = makeDraft();
      draft.q = { text: { en: "Question" }, image: png(mime) };
      const archive = new Uint8Array(
        await (await buildQuestionSetZip([draft])).arrayBuffer()
      );
      expect(Object.keys(unzipSync(archive))).toContain(
        `images/1-q.${extension}`
      );
    }
  });

  it("rejects an unsupported image mime", async () => {
    const draft = makeDraft();
    draft.q = { text: { en: "Question" }, image: png("image/bmp") };
    await expect(buildQuestionSetZip([draft])).rejects.toThrow(
      "Unsupported image format"
    );
  });
});

describe(parseQuestionSetZip, () => {
  it("round-trips text and image bytes in all four languages", async () => {
    const { drafts } = parseQuestionSetZip(
      new Uint8Array(
        await (await buildQuestionSetZip([makeDraft()])).arrayBuffer()
      )
    );

    expect(drafts).toHaveLength(1);
    const [draft] = drafts;
    expect(draft.categoria).toBe("a");
    expect(draft.correct).toEqual(["a"]);
    expect(draft.q.text).toEqual({
      ro: "Întrebare",
      en: "Question",
      de: "Frage",
      hu: "Kérdés",
    });
    expect(draft.q.image?.type).toBe("image/png");
    await expect(bytesOf(draft.q.image as Blob)).resolves.toEqual(pngBytes);
    expect(draft.ans.a.text).toEqual({
      ro: "Da",
      en: "Yes",
      de: "Ja",
      hu: "Igen",
    });
    expect(draft.ans.a.image?.type).toBe("image/png");
    await expect(bytesOf(draft.ans.a.image as Blob)).resolves.toEqual(pngBytes);
    expect(draft.ans.b.text).toEqual({
      ro: "Nu",
      en: "No",
      de: "Nein",
      hu: "Nem",
    });
    expect(draft.ans.b.image).toBeUndefined();
  });

  it("imports a hand-built zip without images", () => {
    const { drafts } = parseQuestionSetZip(
      encodeQuestions([
        {
          categoria: "b",
          v: "b",
          q: { text: { en: "Cats?" } },
          ans: { a: { text: { en: "Maybe" } }, b: { text: { en: "Yes" } } },
        },
      ])
    );

    expect(drafts).toEqual([
      {
        categoria: "b",
        correct: ["b"],
        q: { text: { en: "Cats?" } },
        ans: { a: { text: { en: "Maybe" } }, b: { text: { en: "Yes" } } },
      },
    ]);
  });

  it("imports the shape the current page exports", async () => {
    const archive = encode(
      {
        format: QUESTION_SET_FORMAT,
        version: 1,
        questions: [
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
      },
      {
        "images/question-1.png": pngBytes,
        "images/question-1-answer-a.webp": pngBytes,
      }
    );

    const { drafts } = parseQuestionSetZip(archive);

    expect(drafts).toHaveLength(1);
    const [draft] = drafts;
    expect(draft.categoria).toBe("a");
    expect(draft.correct).toEqual(["a", "c"]);
    expect(draft.q.image?.type).toBe("image/png");
    expect(draft.ans.a.image?.type).toBe("image/webp");
    expect(draft.ans.c.text).toEqual({ en: "Three" });
  });

  it("accepts every supported image extension", () => {
    const mimes: Record<string, string> = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      gif: "image/gif",
      svg: "image/svg+xml",
      avif: "image/avif",
    };
    for (const [extension, mime] of Object.entries(mimes)) {
      const path = `images/1-q.${extension}`;
      const { drafts } = parseQuestionSetZip(
        encodeQuestions(
          [makeQuestion({ q: { text: { en: "Question" }, image: path } })],
          {
            [path]: pngBytes,
          }
        )
      );
      expect(drafts[0].q.image?.type).toBe(mime);
    }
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
    expect(drafts[0].q.text).toEqual({});
    expect(drafts[0].q.image).toBeDefined();
    expect(drafts[0].ans.a.image).toBeDefined();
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
          version: 2,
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
});
