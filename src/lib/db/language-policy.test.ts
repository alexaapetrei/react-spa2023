import { describe, expect, it } from "vite-plus/test";

import { mediaIdFromHash } from "./keys.ts";
import {
  contentHasLanguageText,
  contentText,
  draftTranslationAbsent,
  draftTranslationComplete,
  hasDraftLanguage,
  hasText,
  incompleteTranslation,
  primaryLanguageOfContent,
  primaryLanguageOfDraft,
} from "./language-policy.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
} from "./types.ts";

const content = (
  text: Partial<Record<Language, string>>,
  image?: Blob
): CustomQuestionContent => (image === undefined ? { text } : { text, image });

const draft = (
  question: CustomQuestionContent,
  answers: readonly CustomQuestionContent[],
  primaryLang?: Language
): CustomQuestionDraft => {
  const ans: Record<string, CustomQuestionContent> = {};
  for (const [index, answer] of answers.entries()) {
    ans[String.fromCodePoint(97 + index)] = answer;
  }
  const value: CustomQuestionDraft = {
    categoria: "a",
    correct: ["a"],
    q: question,
    ans,
  };
  if (primaryLang !== undefined) {
    value.primaryLang = primaryLang;
  }
  return value;
};

describe("language policy", () => {
  it("detects meaningful text and trims whitespace", () => {
    expect(hasText("  a ")).toBeTruthy();
    expect(hasText("   ")).toBeFalsy();
    expect(hasText(undefined)).toBeFalsy();
    expect(
      contentHasLanguageText(content({ ro: " ", en: "text" }), "ro")
    ).toBeFalsy();
    expect(
      contentHasLanguageText(content({ ro: " ", en: "text" }), "en")
    ).toBeTruthy();
  });

  it("treats an image as content only when allowed", () => {
    const image = new Blob(["x"], { type: "image/png" });
    const item = content({}, image);
    expect(hasDraftLanguage(item, "ro", true)).toBeTruthy();
    expect(hasDraftLanguage(item, "ro", false)).toBeFalsy();
  });

  it("resolves the primary language of a draft", () => {
    expect(
      primaryLanguageOfDraft(
        draft(content({ ro: "ro", de: "de" }), [content({ ro: "a" })], "de")
      )
    ).toBe("de");
    expect(
      primaryLanguageOfDraft(
        draft(content({ en: "en", de: "de" }), [content({ en: "a" })])
      )
    ).toBe("en");
    expect(
      primaryLanguageOfDraft(
        draft(content({}), [content({ hu: "a" }), content({ hu: "b" })])
      )
    ).toBe("hu");
    expect(
      primaryLanguageOfDraft(draft(content({}), [content({}), content({})]))
    ).toBe("ro");
  });

  it("resolves the primary language of stored content", () => {
    expect(
      primaryLanguageOfContent({
        en: { q: { text: "" }, ans: { a: { text: "a" } } },
        de: { q: { text: "frage" }, ans: { a: { text: "a" } } },
      })
    ).toBe("de");
    expect(
      primaryLanguageOfContent({
        en: {
          q: { text: "", imageId: mediaIdFromHash("image") },
          ans: { a: { text: "" } },
        },
      })
    ).toBe("en");
    expect(
      primaryLanguageOfContent({
        hu: { q: { text: "" }, ans: { a: { text: "valasz" } } },
      })
    ).toBe("hu");
    expect(primaryLanguageOfContent({})).toBe("ro");
  });

  it("distinguishes absent, complete and incomplete translations", () => {
    const value = draft(
      content({ ro: "întrebare", en: "question" }),
      [content({ ro: "a", en: "a" }), content({ ro: "b" })],
      "ro"
    );
    expect(draftTranslationAbsent(value, "de")).toBeTruthy();
    expect(draftTranslationComplete(value, "ro")).toBeTruthy();
    expect(draftTranslationComplete(value, "en")).toBeFalsy();
    expect(incompleteTranslation(value)).toBeTruthy();
    expect(
      incompleteTranslation(
        draft(content({ ro: "întrebare" }), [
          content({ ro: "a" }),
          content({ ro: "b" }),
        ])
      )
    ).toBeFalsy();
  });

  it("reads a corpus value in the requested language with a Romanian fallback", () => {
    expect(contentText("plain", "en")).toBe("plain");
    expect(contentText(undefined, "en")).toBe("");
    expect(contentText({ text: { ro: "română", de: "deutsch" } }, "de")).toBe(
      "deutsch"
    );
    expect(contentText({ text: { ro: "română" } }, "en")).toBe("română");
    expect(contentText({ text: {} }, "en")).toBe("");
  });
});
