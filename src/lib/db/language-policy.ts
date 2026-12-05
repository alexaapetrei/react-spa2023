import type { QuizContent } from "../quiz-types.ts";
import { LANGUAGES, isLanguage } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "./types.ts";

export const hasText = (text: string | undefined): boolean =>
  (text ?? "").trim().length > 0;

export const contentHasLanguageText = (
  content: Pick<CustomQuestionContent, "text">,
  language: Language
): boolean => hasText(content.text[language]);

export const hasDraftLanguage = (
  content: CustomQuestionContent,
  language: Language,
  allowImage: boolean
): boolean =>
  contentHasLanguageText(content, language) ||
  (allowImage && content.image !== undefined);

/**
 * Infers the primary language for a draft that does not name one yet.
 * Romanian content wins, otherwise the first language with question text,
 * then the first language with any answer text, then an image-only question.
 */
export const primaryLanguageOfDraft = (
  draft: CustomQuestionDraft
): Language => {
  if (isLanguage(draft.primaryLang)) {
    return draft.primaryLang;
  }
  const answers = Object.values(draft.ans);
  for (const language of LANGUAGES) {
    if (contentHasLanguageText(draft.q, language)) {
      return language;
    }
  }
  for (const language of LANGUAGES) {
    if (answers.some((answer) => contentHasLanguageText(answer, language))) {
      return language;
    }
  }
  return "ro";
};

interface StoredContentItem {
  readonly text: string;
  readonly imageId?: MediaId | undefined;
}

interface StoredLanguageContent {
  readonly q: StoredContentItem;
  readonly ans: Readonly<Record<string, StoredContentItem>>;
}

/**
 * Infers a primary language for content stored before `primaryLang` existed.
 * Romanian content wins, otherwise the first language with content in
 * `ro → en → de → hu` order.
 */
export const primaryLanguageOfContent = (
  content: Partial<Record<Language, StoredLanguageContent>>
): Language => {
  for (const language of LANGUAGES) {
    if ((content[language]?.q.text ?? "").trim().length > 0) {
      return language;
    }
  }
  for (const language of LANGUAGES) {
    if (content[language]?.q.imageId !== undefined) {
      return language;
    }
  }
  for (const language of LANGUAGES) {
    const entry = content[language];
    if (
      entry !== undefined &&
      Object.values(entry.ans).some(
        (answer) =>
          answer.text.trim().length > 0 || answer.imageId !== undefined
      )
    ) {
      return language;
    }
  }
  return "ro";
};

export const draftTranslationAbsent = (
  draft: CustomQuestionDraft,
  language: Language
): boolean =>
  !contentHasLanguageText(draft.q, language) &&
  Object.values(draft.ans).every(
    (answer) => !contentHasLanguageText(answer, language)
  );

export const draftTranslationComplete = (
  draft: CustomQuestionDraft,
  language: Language
): boolean =>
  contentHasLanguageText(draft.q, language) &&
  Object.values(draft.ans).every((answer) =>
    contentHasLanguageText(answer, language)
  );

export const incompleteTranslation = (draft: CustomQuestionDraft): boolean => {
  const primaryLanguage = primaryLanguageOfDraft(draft);
  return LANGUAGES.some(
    (language) =>
      language !== primaryLanguage &&
      !draftTranslationAbsent(draft, language) &&
      !draftTranslationComplete(draft, language)
  );
};

export const contentText = (
  value: QuizContent | undefined,
  language: Language
): string => {
  if (typeof value === "string") {
    return value;
  }
  if (value === undefined) {
    return "";
  }
  return value.text[language] ?? value.text.ro ?? "";
};
