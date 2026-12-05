import { describe, expect, it } from "vite-plus/test";

import {
  mergedBuiltInQuestion,
  questionFromStored,
  storedFromQuestion,
  toQuizQuestion,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { mediaIdFromHash } from "./keys.ts";

const roImage = mediaIdFromHash("ro-image");
const deImage = mediaIdFromHash("de-image");
const enImage = mediaIdFromHash("en-image");
const sharedImage = mediaIdFromHash("shared-image");

const conflicting: StoredCustomQuestion = {
  id: "a-custom-1",
  categoria: "a",
  primaryLang: "ro",
  v: "a",
  createdAt: 1,
  updatedAt: 2,
  content: {
    ro: {
      q: { text: "Întrebare", imageId: roImage },
      ans: { a: { text: "A", imageId: roImage }, b: { text: "B" } },
      correct: "a",
    },
    de: {
      q: { text: "Frage", imageId: deImage },
      ans: { a: { text: "Antwort", imageId: deImage }, b: { text: "B" } },
      correct: "b",
    },
    en: {
      q: { text: "Question", imageId: enImage },
      ans: { a: { text: "Answer" }, b: { text: "Bee" } },
      correct: "a",
    },
  },
};

const uniform: StoredCustomQuestion = {
  ...conflicting,
  content: {
    ro: {
      q: { text: "Întrebare", imageId: sharedImage },
      ans: { a: { text: "A", imageId: sharedImage }, b: { text: "B" } },
      correct: "a",
    },
    de: {
      q: { text: "Frage", imageId: sharedImage },
      ans: { a: { text: "Antwort", imageId: sharedImage }, b: { text: "B" } },
      correct: "a",
    },
  },
};

describe("legacy question rows", () => {
  it("keeps per-language images for a conflicting record", () => {
    expect(toQuizQuestion(conflicting, "de").q).toStrictEqual({
      text: { de: "Frage" },
      imageId: deImage,
    });
    expect(toQuizQuestion(conflicting, "en").q).toStrictEqual({
      text: { en: "Question" },
      imageId: enImage,
    });
    expect(toQuizQuestion(conflicting, "en").ans.a).toStrictEqual({
      text: { en: "Answer" },
    });
  });

  it("keeps the effective language's correct-answer encoding", () => {
    expect(toQuizQuestion(conflicting, "de").v).toBe("b");
    expect(toQuizQuestion(conflicting, "hu").v).toBe("a");
  });

  it("falls back to the primary language text and image", () => {
    expect(toQuizQuestion(conflicting, "hu").q).toStrictEqual({
      text: { hu: "Întrebare" },
      imageId: roImage,
    });
    expect(toQuizQuestion(conflicting, "hu").ans.a).toStrictEqual({
      text: { hu: "A" },
      imageId: roImage,
    });
  });

  it("uses the canonical projection for a shared-image record", () => {
    expect(toQuizQuestion(uniform, "de").q).toStrictEqual({
      text: { de: "Frage" },
      imageId: sharedImage,
    });
    expect(toQuizQuestion(uniform, "hu").q).toStrictEqual({
      text: { hu: "Întrebare" },
      imageId: sharedImage,
    });
  });

  it("collapses conflicting images when the editor/export path loads it", () => {
    const document = questionFromStored(conflicting);

    expect(document.q.image).toBe(roImage);
    expect(document.ans.a?.image).toBe(roImage);
    expect(document.ans.b?.image).toBeUndefined();
  });

  it("normalizes conflicting rows when the document is written back", () => {
    const rows = storedFromQuestion(questionFromStored(conflicting));

    expect(rows.content.ro?.q.imageId).toBe(roImage);
    expect(rows.content.de?.q.imageId).toBe(roImage);
    expect(rows.content.en?.q.imageId).toBe(roImage);
    expect(rows.content.de?.correct).toBe("a");
  });

  it("keeps the existing overlay branch for a built-in edit", () => {
    const builtIn = {
      id: "a-1",
      categoria: "a",
      q: "Built-in",
      ans: { a: "A" },
      v: "a",
    };

    expect(mergedBuiltInQuestion(builtIn, conflicting, "de").q).toStrictEqual({
      text: { de: "Frage" },
      imageId: deImage,
    });
    expect(mergedBuiltInQuestion(builtIn, conflicting, "hu")).toStrictEqual(
      builtIn
    );
  });
});
