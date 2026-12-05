import { Schema } from "effect";
import type { Row } from "tinybase";

import type { Category, LocalizedContent } from "../quiz-types.ts";
import { normalizeSearchText } from "./corpus/search-text.ts";
import { splitCustomContentRowId } from "./keys.ts";
import {
  draftTranslationAbsent,
  draftTranslationComplete,
  hasDraftLanguage,
  hasText,
  primaryLanguageOfDraft,
} from "./language-policy.ts";
import { getMedia } from "./media.ts";
import type { Content, LanguageMap, QuestionDoc } from "./question-model.ts";
import { LANGUAGES, MediaIdSchema, isLanguage, isRecord } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "./types.ts";

export { primaryLanguageOfDraft } from "./language-policy.ts";

export const MIN_ANSWERS = 2;

export const MAX_ANSWERS = 20;

export interface StoredAnswerContent {
  text: string;
  imageId?: MediaId;
}

export interface StoredQuestionContent {
  q: StoredAnswerContent;
  ans: Record<string, StoredAnswerContent>;
  correct?: string;
}

export interface StoredCustomQuestion {
  id: string;
  categoria: string;
  primaryLang: Language;
  v: string;
  createdAt: number;
  updatedAt: number;
  content: Partial<Record<Language, StoredQuestionContent>>;
}

export interface StoredQuestionMeta {
  categoria: string;
  primaryLang?: Language;
  v: string;
  createdAt: number;
  updatedAt: number;
}

export interface DraftToStoredOptions {
  id: string;
  draft: CustomQuestionDraft;
  createdAt: number;
  updatedAt: number;
  mediaIds: ReadonlyMap<Blob, MediaId>;
}

export interface DecodedContentRow {
  questionId: string;
  lang: Language;
  content: StoredQuestionContent;
}

const isBlob = (value: unknown): value is Blob => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as {
    arrayBuffer?: unknown;
    size?: unknown;
    type?: unknown;
  };
  return (
    typeof candidate.arrayBuffer === "function" &&
    typeof candidate.size === "number" &&
    typeof candidate.type === "string"
  );
};

const mediaIdOf = (value: unknown): MediaId | undefined =>
  Schema.is(MediaIdSchema)(value) ? value : undefined;

const assertContent = (value: unknown, label: string): void => {
  if (!isRecord(value) || !isRecord(value.text)) {
    throw new Error(`${label} must store a text record.`);
  }
  for (const [lang, text] of Object.entries(value.text)) {
    if (!isLanguage(lang)) {
      throw new Error(`${label} uses the unsupported language "${lang}".`);
    }
    if (typeof text !== "string") {
      throw new TypeError(`${label} text for ${lang} must be a string.`);
    }
  }
  if (value.image !== undefined && !isBlob(value.image)) {
    throw new Error(`${label} image must be a Blob.`);
  }
};

// eslint-disable-next-line complexity
export const validateDraft = (draft: CustomQuestionDraft): void => {
  if (!isRecord(draft)) {
    throw new Error("A custom question must be an object.");
  }
  if (
    typeof draft.categoria !== "string" ||
    draft.categoria.trim().length === 0
  ) {
    throw new Error("A custom question requires a non-empty category.");
  }
  assertContent(draft.q, "The question");
  if (!isRecord(draft.ans)) {
    throw new Error("A custom question requires an answers record.");
  }
  const keys = Object.keys(draft.ans);
  if (keys.length < MIN_ANSWERS || keys.length > MAX_ANSWERS) {
    throw new Error(
      `A custom question needs between ${MIN_ANSWERS} and ${MAX_ANSWERS} answers, received ${keys.length}.`
    );
  }
  for (const key of keys) {
    if (key.length === 0) {
      throw new Error("Answer keys must not be empty.");
    }
    if (key.length !== 1) {
      throw new Error('Answer keys must be a single character, such as "a".');
    }
    assertContent(draft.ans[key], `Answer "${key}"`);
  }
  const primaryLang = primaryLanguageOfDraft(draft);
  if (!hasDraftLanguage(draft.q, primaryLang, true)) {
    throw new Error(
      `The question needs text or an image in its primary language "${primaryLang}".`
    );
  }
  for (const key of keys) {
    const answer = draft.ans[key] as CustomQuestionContent;
    if (!hasDraftLanguage(answer, primaryLang, true)) {
      throw new Error(
        `Answer "${key}" needs text or an image in the primary language "${primaryLang}".`
      );
    }
  }
  for (const lang of LANGUAGES) {
    if (lang === primaryLang || draftTranslationAbsent(draft, lang)) {
      continue;
    }
    if (!draftTranslationComplete(draft, lang)) {
      throw new Error(
        `The "${lang}" translation must include the question and every answer, or be left empty.`
      );
    }
  }
  if (!Array.isArray(draft.correct) || draft.correct.length === 0) {
    throw new Error("A custom question requires at least one correct answer.");
  }
  const seen = new Set<string>();
  for (const key of draft.correct) {
    if (typeof key !== "string" || !Object.hasOwn(draft.ans, key)) {
      throw new Error(`The correct answer "${key}" is not one of the answers.`);
    }
    if (seen.has(key)) {
      throw new Error(`The correct answer "${key}" is listed more than once.`);
    }
    seen.add(key);
  }
};

export const collectDraftImages = (
  drafts: readonly CustomQuestionDraft[]
): Blob[] => {
  const images = new Set<Blob>();
  for (const draft of drafts) {
    if (draft.q.image !== undefined) {
      images.add(draft.q.image);
    }
    for (const answer of Object.values(draft.ans)) {
      if (answer.image !== undefined) {
        images.add(answer.image);
      }
    }
  }
  return [...images];
};

const resolveImage = (
  content: CustomQuestionContent,
  mediaIds: ReadonlyMap<Blob, MediaId>
): MediaId | undefined =>
  content.image === undefined ? undefined : mediaIds.get(content.image);

const questionLanguageIsComplete = (
  question: QuestionDoc,
  language: Language
): boolean =>
  hasText(question.q.text[language]) &&
  Object.values(question.ans).every((answer) => hasText(answer.text[language]));

export const storedFromQuestion = (
  question: QuestionDoc
): StoredCustomQuestion => {
  if (question.primaryLanguage === undefined) {
    throw new Error("A stored question requires a primary language.");
  }
  const { primaryLanguage } = question;
  const content: StoredCustomQuestion["content"] = {};
  for (const language of LANGUAGES) {
    if (
      language !== primaryLanguage &&
      !questionLanguageIsComplete(question, language)
    ) {
      continue;
    }
    const ans: Record<string, StoredAnswerContent> = {};
    for (const [key, value] of Object.entries(question.ans)) {
      const { image: imageId, text } = value;
      ans[key] =
        imageId === undefined
          ? { text: text[language] ?? "" }
          : { text: text[language] ?? "", imageId };
    }
    const imageId = question.q.image;
    content[language] = {
      q:
        imageId === undefined
          ? { text: question.q.text[language] ?? "" }
          : { text: question.q.text[language] ?? "", imageId },
      ans,
      correct: question.correct.join(""),
    };
  }
  return {
    id: question.id,
    categoria: question.categoria,
    primaryLang: primaryLanguage,
    v: question.correct.join(""),
    createdAt: question.createdAt ?? 0,
    updatedAt: question.updatedAt ?? 0,
    content,
  };
};

export const questionFromDraft = (
  draft: CustomQuestionDraft,
  mediaIds: ReadonlyMap<Blob, MediaId>
): QuestionDoc => ({
  id: draft.id ?? "",
  categoria: draft.categoria,
  primaryLanguage: primaryLanguageOfDraft(draft),
  q: { text: draft.q.text, image: resolveImage(draft.q, mediaIds) },
  ans: Object.fromEntries(
    Object.entries(draft.ans).map(([key, value]) => [
      key,
      { text: value.text, image: resolveImage(value, mediaIds) },
    ])
  ),
  correct: draft.correct,
  createdAt: draft.createdAt,
});

export const storedFromDraft = ({
  id,
  draft,
  createdAt,
  updatedAt,
  mediaIds,
}: DraftToStoredOptions): StoredCustomQuestion =>
  storedFromQuestion({
    ...questionFromDraft(draft, mediaIds),
    id,
    createdAt,
    updatedAt,
  });

export const contentSearchText = (content: StoredQuestionContent): string =>
  normalizeSearchText(
    [
      content.q.text,
      ...Object.values(content.ans).map((answer) => answer.text),
    ].join(" ")
  );

export const questionRow = (question: StoredCustomQuestion): Row => ({
  categoria: question.categoria,
  primaryLang: question.primaryLang,
  correct: question.v,
  createdAt: question.createdAt,
  updatedAt: question.updatedAt,
});

export const contentRow = (
  questionId: string,
  lang: Language,
  content: StoredQuestionContent
): Row => {
  const row: Row = {
    questionId,
    lang,
    text: content.q.text,
    answers: Object.fromEntries(
      Object.entries(content.ans).map(([key, answer]) => [
        key,
        { text: answer.text, imageId: answer.imageId ?? null },
      ])
    ),
    search: contentSearchText(content),
    imageId: content.q.imageId ?? null,
  };
  if (content.correct !== undefined) {
    row.correct = content.correct;
  }
  return row;
};

export const metaFromRow = (row: Row): StoredQuestionMeta | undefined => {
  if (typeof row.categoria !== "string" || typeof row.correct !== "string") {
    return undefined;
  }
  const createdAt = typeof row.createdAt === "number" ? row.createdAt : 0;
  const updatedAt =
    typeof row.updatedAt === "number" ? row.updatedAt : createdAt;
  const primaryLang = isLanguage(row.primaryLang) ? row.primaryLang : undefined;
  return primaryLang === undefined
    ? { categoria: row.categoria, v: row.correct, createdAt, updatedAt }
    : {
        categoria: row.categoria,
        primaryLang,
        v: row.correct,
        createdAt,
        updatedAt,
      };
};

const decodeAnswers = (value: unknown): Record<string, StoredAnswerContent> => {
  if (!isRecord(value)) {
    return {};
  }
  const entries = Object.entries(value).flatMap(
    ([key, entry]): [string, StoredAnswerContent][] => {
      if (!isRecord(entry) || typeof entry.text !== "string") {
        return [];
      }
      const imageId = mediaIdOf(entry.imageId);
      return [
        [
          key,
          imageId === undefined
            ? { text: entry.text }
            : { text: entry.text, imageId },
        ],
      ];
    }
  );
  return Object.fromEntries(entries);
};

export const contentFromRow = (
  rowId: string,
  row: Row
): DecodedContentRow | undefined => {
  if (typeof row.text !== "string") {
    return undefined;
  }
  const split = splitCustomContentRowId(rowId);
  const questionId =
    split?.questionId ??
    (typeof row.questionId === "string" ? row.questionId : undefined);
  const lang = split?.lang ?? (isLanguage(row.lang) ? row.lang : undefined);
  if (
    questionId === undefined ||
    questionId.length === 0 ||
    lang === undefined
  ) {
    return undefined;
  }
  const q: StoredAnswerContent = { text: row.text };
  const imageId = mediaIdOf(row.imageId);
  if (imageId !== undefined) {
    q.imageId = imageId;
  }
  const content: StoredQuestionContent = {
    q,
    ans: decodeAnswers(row.answers),
  };
  if (typeof row.correct === "string") {
    content.correct = row.correct;
  }
  return {
    questionId,
    lang,
    content,
  };
};

export const answerKeysOf = (question: StoredCustomQuestion): string[] => {
  const keys = new Set<string>();
  for (const language of LANGUAGES) {
    for (const key of Object.keys(question.content[language]?.ans ?? {})) {
      keys.add(key);
    }
  }
  return [...keys];
};

/**
 * Infers a primary language for content stored before `primaryLang` existed.
 * Romanian content wins, otherwise the first language with content in
 * `ro → en → de → hu` order.
 */
export { primaryLanguageOfContent } from "./language-policy.ts";

const storedLanguageIsComplete = (
  question: StoredCustomQuestion,
  lang: Language
): boolean => {
  const context = question.content[lang];
  if ((context?.q.text ?? "").trim().length === 0) {
    return false;
  }
  return answerKeysOf(question).every(
    (key) => (context?.ans[key]?.text ?? "").trim().length > 0
  );
};

const effectiveLanguage = (
  question: StoredCustomQuestion,
  lang: Language
): Language =>
  lang === question.primaryLang || storedLanguageIsComplete(question, lang)
    ? lang
    : question.primaryLang;

const storedImage = async (imageId: MediaId): Promise<Blob | undefined> => {
  try {
    return await getMedia(imageId);
  } catch {
    return undefined;
  }
};

export const correctKeys = (value: string): string[] =>
  value.replaceAll(",", "").split("").filter(Boolean);

const draftableLanguages = (
  question: StoredCustomQuestion
): readonly Language[] =>
  LANGUAGES.filter(
    (lang) =>
      lang === question.primaryLang || storedLanguageIsComplete(question, lang)
  );

const contentFromStored = (
  question: StoredCustomQuestion,
  pick: (content: StoredQuestionContent) => StoredAnswerContent | undefined,
  languages: readonly Language[]
): Content<MediaId> => {
  const text: LanguageMap<string> = {};
  let image: MediaId | undefined;
  for (const language of languages) {
    const content = question.content[language];
    if (content === undefined) {
      continue;
    }
    const item = pick(content);
    if (item === undefined) {
      continue;
    }
    text[language] = item.text;
    image ??= item.imageId;
  }
  return image === undefined ? { text } : { text, image };
};

export const questionFromStored = (
  question: StoredCustomQuestion,
  languages: readonly Language[] = draftableLanguages(question)
): QuestionDoc => {
  const ans: Record<string, Content<MediaId>> = {};
  for (const key of answerKeysOf(question)) {
    ans[key] = contentFromStored(
      question,
      (content) => content.ans[key],
      languages
    );
  }
  return {
    id: question.id,
    categoria: question.categoria,
    primaryLanguage: question.primaryLang,
    q: contentFromStored(question, (content) => content.q, languages),
    ans,
    correct: correctKeys(
      question.content[question.primaryLang]?.correct ?? question.v
    ),
    createdAt: question.createdAt,
    updatedAt: question.updatedAt,
  };
};

const effectiveLanguageOfDoc = (
  question: QuestionDoc,
  lang: Language
): Language => {
  const primary = question.primaryLanguage;
  if (primary === undefined) {
    return lang;
  }
  return lang === primary || questionLanguageIsComplete(question, lang)
    ? lang
    : primary;
};

const localizedFromDoc = (
  content: Content<MediaId>,
  displayLanguage: Language,
  effective: Language
): LocalizedContent => {
  const localized: LocalizedContent = {
    text: { [displayLanguage]: content.text[effective] ?? "" },
  };
  if (content.image !== undefined) {
    localized.imageId = content.image;
  }
  return localized;
};

export const toQuizQuestionFromDoc = (
  question: QuestionDoc,
  lang: Language
): Category => {
  const effective = effectiveLanguageOfDoc(question, lang);
  return {
    id: question.id,
    q: localizedFromDoc(question.q, lang, effective),
    ans: Object.fromEntries(
      Object.entries(question.ans).map(([key, content]) => [
        key,
        localizedFromDoc(content, lang, effective),
      ])
    ),
    v: question.correct.join(""),
  };
};

const localizedFrom = (
  entry: StoredQuestionContent | undefined,
  key: string,
  requestedLang: Language
): LocalizedContent => {
  const item = key === "q" ? entry?.q : entry?.ans[key];
  const localized: LocalizedContent = {
    text: { [requestedLang]: item?.text ?? "" },
  };
  if (item?.imageId !== undefined) {
    localized.imageId = item.imageId;
  }
  return localized;
};

const hasUniformImages = (
  items: readonly { readonly imageId?: MediaId }[]
): boolean => {
  const [first] = items;
  return items.every((item) => item.imageId === first?.imageId);
};

const hasUniformStoredImages = (question: StoredCustomQuestion): boolean => {
  const languages = draftableLanguages(question);
  const content = languages.flatMap((language) => {
    const entry = question.content[language];
    return entry === undefined ? [] : [entry];
  });
  if (!hasUniformImages(content.map((entry) => entry.q))) {
    return false;
  }
  return answerKeysOf(question).every((key) =>
    hasUniformImages(
      content.flatMap((entry) => {
        const answer = entry.ans[key];
        return answer === undefined ? [] : [answer];
      })
    )
  );
};

const legacyToQuizQuestion = (
  question: StoredCustomQuestion,
  lang: Language
): Category => {
  const effective = effectiveLanguage(question, lang);
  const entry = question.content[effective];
  const ans = Object.fromEntries(
    answerKeysOf(question).map((key) => [key, localizedFrom(entry, key, lang)])
  );
  return {
    id: question.id,
    q: localizedFrom(entry, "q", lang),
    ans,
    v: (entry?.correct ?? question.v).replaceAll(",", ""),
  };
};

/**
 * Renders a whole question in one language. Ordinary records use the canonical
 * document and projection; legacy records with per-language image identifiers
 * keep their existing projection so no image metadata is lost.
 */
export const toQuizQuestion = (
  question: StoredCustomQuestion,
  lang: Language
): Category => {
  const effective = effectiveLanguage(question, lang);
  const view = hasUniformStoredImages(question)
    ? toQuizQuestionFromDoc(questionFromStored(question, [effective]), lang)
    : legacyToQuizQuestion(question, lang);
  view.v = (question.content[effective]?.correct ?? question.v).replaceAll(
    ",",
    ""
  );
  return view;
};

export const mergedBuiltInQuestion = (
  question: Category,
  edit: StoredCustomQuestion | undefined,
  lang: Language
): Category =>
  edit !== undefined && edit.content[lang] !== undefined
    ? toQuizQuestion(edit, lang)
    : question;

const resolveContent = async (
  content: Content<MediaId>
): Promise<CustomQuestionContent> => {
  const image =
    content.image === undefined ? undefined : await storedImage(content.image);
  return image === undefined
    ? { text: content.text }
    : { text: content.text, image };
};

export const draftFromQuestion = async (
  question: QuestionDoc
): Promise<CustomQuestionDraft> => {
  const ans = Object.fromEntries(
    await Promise.all(
      Object.entries(question.ans).map(
        async ([key, value]) => [key, await resolveContent(value)] as const
      )
    )
  );
  const draft: CustomQuestionDraft = {
    categoria: question.categoria,
    correct: [...question.correct],
    q: await resolveContent(question.q),
    ans,
  };
  if (question.primaryLanguage !== undefined) {
    draft.primaryLang = question.primaryLanguage;
  }
  return draft;
};

export const draftFromStored = async (
  question: StoredCustomQuestion
): Promise<CustomQuestionDraft> =>
  await draftFromQuestion(questionFromStored(question));
