import type { Row } from "tinybase";

import type { Category, LangKeys, LocalizedContent } from "../quiz-types.ts";
import { normalizeSearchText } from "./corpus/search-text.ts";
import { splitCustomContentRowId } from "./keys.ts";
import { getMedia } from "./media.ts";
import { LANGUAGES, isLanguage, isRecord } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "./types.ts";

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
  typeof value === "string" && value.length > 0
    ? (value as MediaId)
    : undefined;

const contentHasLanguageText = (
  content: CustomQuestionContent,
  lang: Language
): boolean => (content.text[lang] ?? "").trim().length > 0;

const contentHasLanguage = (
  content: CustomQuestionContent,
  lang: Language,
  allowImage: boolean
): boolean =>
  contentHasLanguageText(content, lang) ||
  (allowImage && content.image !== undefined);

const draftAnswerList = (
  draft: CustomQuestionDraft
): readonly CustomQuestionContent[] => Object.values(draft.ans);

/**
 * Infers the primary language for a draft that does not name one yet.
 * Romanian content wins, otherwise the first language with question text,
 * then the first language with any text, then an image-only question.
 */
export const primaryLanguageOfDraft = (
  draft: CustomQuestionDraft
): Language => {
  if (isLanguage(draft.primaryLang)) {
    return draft.primaryLang;
  }
  for (const lang of LANGUAGES) {
    if (contentHasLanguageText(draft.q, lang)) {
      return lang;
    }
  }
  for (const lang of LANGUAGES) {
    if (
      draftAnswerList(draft).some((answer) =>
        contentHasLanguageText(answer, lang)
      )
    ) {
      return lang;
    }
  }
  return "ro";
};

const draftLanguageIsAbsent = (
  draft: CustomQuestionDraft,
  lang: Language
): boolean =>
  (draft.q.text[lang] ?? "").trim().length === 0 &&
  draftAnswerList(draft).every(
    (answer) => (answer.text[lang] ?? "").trim().length === 0
  );

const draftLanguageIsComplete = (
  draft: CustomQuestionDraft,
  lang: Language
): boolean =>
  contentHasLanguageText(draft.q, lang) &&
  draftAnswerList(draft).every((answer) =>
    contentHasLanguageText(answer, lang)
  );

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
  if (!contentHasLanguage(draft.q, primaryLang, true)) {
    throw new Error(
      `The question needs text or an image in its primary language "${primaryLang}".`
    );
  }
  for (const key of keys) {
    const answer = draft.ans[key] as CustomQuestionContent;
    if (!contentHasLanguage(answer, primaryLang, true)) {
      throw new Error(
        `Answer "${key}" needs text or an image in the primary language "${primaryLang}".`
      );
    }
  }
  for (const lang of LANGUAGES) {
    if (lang === primaryLang || draftLanguageIsAbsent(draft, lang)) {
      continue;
    }
    if (!draftLanguageIsComplete(draft, lang)) {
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
      throw new Error(
        `The correct answer "${String(key)}" is not one of the answers.`
      );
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

const storedContent = (
  content: CustomQuestionContent,
  lang: Language,
  mediaIds: ReadonlyMap<Blob, MediaId>
): StoredAnswerContent => {
  const imageId =
    content.image === undefined ? undefined : mediaIds.get(content.image);
  const stored: StoredAnswerContent = { text: content.text[lang] ?? "" };
  if (imageId !== undefined) {
    stored.imageId = imageId;
  }
  return stored;
};

export const storedFromDraft = ({
  id,
  draft,
  createdAt,
  updatedAt,
  mediaIds,
}: DraftToStoredOptions): StoredCustomQuestion => {
  const primaryLang = primaryLanguageOfDraft(draft);
  const content: StoredCustomQuestion["content"] = {};
  for (const lang of LANGUAGES) {
    if (lang !== primaryLang && !draftLanguageIsComplete(draft, lang)) {
      continue;
    }
    const ans: Record<string, StoredAnswerContent> = {};
    for (const [key, value] of Object.entries(draft.ans)) {
      ans[key] = storedContent(value, lang, mediaIds);
    }
    content[lang] = {
      q: storedContent(draft.q, lang, mediaIds),
      ans,
      correct: draft.correct.join(""),
    };
  }
  return {
    id,
    categoria: draft.categoria,
    primaryLang,
    v: draft.correct.join(""),
    createdAt,
    updatedAt,
    content,
  };
};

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
export const primaryLanguageOfContent = (
  content: Partial<Record<Language, StoredQuestionContent>>
): Language => {
  for (const lang of LANGUAGES) {
    if ((content[lang]?.q.text ?? "").trim().length > 0) {
      return lang;
    }
  }
  for (const lang of LANGUAGES) {
    if (content[lang]?.q.imageId !== undefined) {
      return lang;
    }
  }
  for (const lang of LANGUAGES) {
    const entry = content[lang];
    if (
      entry !== undefined &&
      Object.values(entry.ans).some(
        (answer) =>
          answer.text.trim().length > 0 || answer.imageId !== undefined
      )
    ) {
      return lang;
    }
  }
  return "ro";
};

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

const localizedFrom = (
  entry: StoredQuestionContent | undefined,
  key: string,
  requestedLang: Language
): LocalizedContent => {
  const item = key === "q" ? entry?.q : entry?.ans[key];
  const localized: LocalizedContent = {
    text: { [requestedLang]: item?.text ?? "" } as Partial<
      Record<LangKeys, string>
    >,
  };
  if (item?.imageId !== undefined) {
    localized.imageId = item.imageId;
  }
  return localized;
};

/**
 * Renders a whole question in one language. When the requested language has no
 * complete translation, the whole question renders in its primary language;
 * items are never mixed across languages.
 */
export const toQuizQuestion = (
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

export const mergedBuiltInQuestion = (
  question: Category,
  edit: StoredCustomQuestion | undefined,
  lang: Language
): Category =>
  edit !== undefined && edit.content[lang] !== undefined
    ? toQuizQuestion(edit, lang)
    : question;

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

const contentToDraft = async (
  question: StoredCustomQuestion,
  pick: (content: StoredQuestionContent) => StoredAnswerContent | undefined
): Promise<CustomQuestionContent> => {
  const text: Partial<Record<Language, string>> = {};
  let imageId: MediaId | undefined;
  for (const language of draftableLanguages(question)) {
    const content = question.content[language];
    if (content === undefined) {
      continue;
    }
    const item = pick(content);
    if (item === undefined) {
      continue;
    }
    text[language] = item.text;
    imageId ??= item.imageId;
  }
  const image = imageId === undefined ? undefined : await storedImage(imageId);
  return image === undefined ? { text } : { text, image };
};

export const draftFromStored = async (
  question: StoredCustomQuestion
): Promise<CustomQuestionDraft> => {
  const keys = answerKeysOf(question);
  const contents = await Promise.all(
    keys.map((key) => contentToDraft(question, (content) => content.ans[key]))
  );
  const ans: Record<string, CustomQuestionContent> = {};
  for (const [index, key] of keys.entries()) {
    ans[key] = contents[index] as CustomQuestionContent;
  }
  return {
    categoria: question.categoria,
    primaryLang: question.primaryLang,
    correct: correctKeys(
      question.content[question.primaryLang]?.correct ?? question.v
    ),
    q: await contentToDraft(question, (content) => content.q),
    ans,
  };
};
