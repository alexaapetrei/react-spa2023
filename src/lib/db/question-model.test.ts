import { describe, expect, it } from "vite-plus/test";

import {
  draftFromStored,
  mergedBuiltInQuestion,
  questionFromDraft,
  questionFromStored,
  storedFromDraft,
  storedFromQuestion,
  toQuizQuestionFromDoc,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { mediaIdFromHash } from "./keys.ts";
import type { CustomQuestionDraft } from "./types.ts";

const imageId = mediaIdFromHash("image-1");

const stored: StoredCustomQuestion = {
  id: "a-custom-1",
  categoria: "a",
  primaryLang: "ro",
  v: "a",
  createdAt: 1,
  updatedAt: 2,
  content: {
    ro: {
      q: { text: "Întrebare", imageId },
      ans: { a: { text: "A", imageId }, b: { text: "B" } },
      correct: "a",
    },
    en: {
      q: { text: "Question", imageId },
      ans: { a: { text: "A", imageId }, b: { text: "B" } },
      correct: "a",
    },
  },
};

describe("question model", () => {
  it("maps stored rows to one multilingual document", () => {
    const question = questionFromStored(stored);

    expect(question.q).toStrictEqual({
      text: { ro: "Întrebare", en: "Question" },
      image: imageId,
    });
    expect(question.ans.a).toStrictEqual({
      text: { ro: "A", en: "A" },
      image: imageId,
    });
    expect(question.ans.b).toStrictEqual({ text: { ro: "B", en: "B" } });
    expect(question.correct).toStrictEqual(["a"]);
    expect(question.primaryLanguage).toBe("ro");
  });

  it("round-trips a stored question without changing its rows", () => {
    expect(storedFromQuestion(questionFromStored(stored))).toStrictEqual(
      stored
    );
  });

  it("keeps a missing translation missing", () => {
    const withMissing: StoredCustomQuestion = {
      ...stored,
      content: {
        ro: stored.content.ro ?? { q: { text: "" }, ans: {} },
      },
    };
    const question = questionFromStored(withMissing);

    expect(question.q.text).toStrictEqual({ ro: "Întrebare" });
    expect(storedFromQuestion(question)).toStrictEqual(withMissing);
  });

  it("projects a document to a single rendering language", () => {
    const question = questionFromStored(stored);

    expect(toQuizQuestionFromDoc(question, "en").q).toStrictEqual({
      text: { en: "Question" },
      imageId,
    });
    expect(toQuizQuestionFromDoc(question, "de").q).toStrictEqual({
      text: { de: "Întrebare" },
      imageId,
    });
    expect(toQuizQuestionFromDoc(question, "de").v).toBe("a");
  });

  it("maps a draft through the canonical document", async () => {
    const draft: CustomQuestionDraft = {
      categoria: "a",
      primaryLang: "ro",
      correct: ["a"],
      q: { text: { ro: "Întrebare" } },
      ans: {
        a: { text: { ro: "A" } },
        b: { text: { ro: "B" } },
      },
    };
    const question = {
      ...questionFromDraft(draft, new Map()),
      id: "a-new",
      createdAt: 1,
      updatedAt: 2,
    };
    const rows = storedFromQuestion(question);

    expect(rows.primaryLang).toBe("ro");
    expect(rows.content.ro?.q.text).toBe("Întrebare");
    expect(rows.content.ro?.ans.b?.text).toBe("B");
    expect(rows.v).toBe("a");

    const reloaded = await draftFromStored(rows);

    expect(reloaded).toStrictEqual(draft);
  });

  it("uses one shared image for every language row", () => {
    const blob = new Blob(["image"], { type: "image/png" });
    const draft: CustomQuestionDraft = {
      categoria: "a",
      primaryLang: "ro",
      correct: ["a"],
      q: { text: { ro: "Întrebare", en: "Question" }, image: blob },
      ans: {
        a: { text: { ro: "A", en: "A" }, image: blob },
        b: { text: { ro: "B", en: "B" } },
      },
    };

    const question = storedFromDraft({
      id: "a-image",
      draft,
      createdAt: 1,
      updatedAt: 2,
      mediaIds: new Map([[blob, imageId]]),
    });

    expect(question.content.ro?.q.imageId).toBe(imageId);
    expect(question.content.en?.q.imageId).toBe(imageId);
    expect(question.content.ro?.ans.a?.imageId).toBe(imageId);
    expect(question.content.en?.ans.a?.imageId).toBe(imageId);
  });

  it("keeps the built-in overlay precedence", () => {
    const builtIn = {
      id: "a-1",
      categoria: "a",
      q: "Built-in",
      ans: { a: "A" },
      v: "a",
    };

    expect(mergedBuiltInQuestion(builtIn, undefined, "en")).toStrictEqual(
      builtIn
    );
    expect(mergedBuiltInQuestion(builtIn, stored, "ro").q).toStrictEqual({
      text: { ro: "Întrebare" },
      imageId,
    });
    expect(mergedBuiltInQuestion(builtIn, stored, "de")).toStrictEqual(builtIn);
  });
});
