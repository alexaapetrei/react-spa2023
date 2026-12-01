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
}

export interface StoredCustomQuestion {
  id: string;
  categoria: string;
  v: string;
  createdAt: number;
  updatedAt: number;
  content: Partial<Record<Language, StoredQuestionContent>>;
}

export interface StoredQuestionMeta {
  categoria: string;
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

const contentHasAnyContent = (content: CustomQuestionContent): boolean =>
  LANGUAGES.some((lang) => contentHasLanguageText(content, lang)) ||
  content.image !== undefined;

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
  if (!contentHasAnyContent(draft.q)) {
    throw new Error(
      "The question needs text or an image in at least one language."
    );
  }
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
    const answer = draft.ans[key];
    assertContent(answer, `Answer "${key}"`);
    if (!contentHasAnyContent(answer)) {
      throw new Error(
        `Answer "${key}" needs text or an image in at least one language.`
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
  const content: StoredCustomQuestion["content"] = {};
  for (const lang of LANGUAGES) {
    const ans: Record<string, StoredAnswerContent> = {};
    for (const [key, value] of Object.entries(draft.ans)) {
      ans[key] = storedContent(value, lang, mediaIds);
    }
    content[lang] = { q: storedContent(draft.q, lang, mediaIds), ans };
  }
  return {
    id,
    categoria: draft.categoria,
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
  correct: question.v,
  createdAt: question.createdAt,
  updatedAt: question.updatedAt,
});

export const contentRow = (
  questionId: string,
  lang: Language,
  content: StoredQuestionContent
): Row => ({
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
});

export const metaFromRow = (row: Row): StoredQuestionMeta | undefined => {
  if (typeof row.categoria !== "string" || typeof row.correct !== "string") {
    return undefined;
  }
  const createdAt = typeof row.createdAt === "number" ? row.createdAt : 0;
  const updatedAt =
    typeof row.updatedAt === "number" ? row.updatedAt : createdAt;
  return { categoria: row.categoria, v: row.correct, createdAt, updatedAt };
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
  return { questionId, lang, content: { q, ans: decodeAnswers(row.answers) } };
};

const fallbackOrder = (lang: Language): Language[] => {
  const order: Language[] = [lang];
  if (lang !== "ro") {
    order.push("ro");
  }
  for (const candidate of LANGUAGES) {
    if (!order.includes(candidate)) {
      order.push(candidate);
    }
  }
  return order;
};

const localizedContent = (
  content: Partial<Record<Language, StoredQuestionContent>>,
  key: string,
  lang: Language
): LocalizedContent => {
  let text = "";
  let imageId: MediaId | undefined;
  for (const language of fallbackOrder(lang)) {
    const entry = content[language];
    const item = key === "q" ? entry?.q : entry?.ans[key];
    if (item === undefined) {
      continue;
    }
    const { text: itemText, imageId: itemImageId } = item;
    if (text.length === 0 && itemText.length > 0) {
      text = itemText;
    }
    if (imageId === undefined && itemImageId !== undefined) {
      imageId = itemImageId;
    }
    if (text.length > 0 && imageId !== undefined) {
      break;
    }
  }
  const localized: LocalizedContent = {
    text: { [lang]: text } as Partial<Record<LangKeys, string>>,
  };
  if (imageId !== undefined) {
    localized.imageId = imageId;
  }
  return localized;
};

export const toQuizQuestion = (
  question: StoredCustomQuestion,
  lang: Language
): Category => {
  const answerKeys = new Set<string>();
  for (const language of LANGUAGES) {
    for (const key of Object.keys(question.content[language]?.ans ?? {})) {
      answerKeys.add(key);
    }
  }
  const ans = Object.fromEntries(
    [...answerKeys].map((key) => [
      key,
      localizedContent(question.content, key, lang),
    ])
  );
  return {
    id: question.id,
    q: localizedContent(question.content, "q", lang),
    ans,
    v: question.v.replaceAll(",", ""),
  };
};

const storedImage = async (imageId: MediaId): Promise<Blob | undefined> => {
  try {
    return await getMedia(imageId);
  } catch {
    return undefined;
  }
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

export const correctKeys = (value: string): string[] =>
  value.replaceAll(",", "").split("").filter(Boolean);

const contentToDraft = async (
  question: StoredCustomQuestion,
  pick: (content: StoredQuestionContent) => StoredAnswerContent | undefined
): Promise<CustomQuestionContent> => {
  const text: Partial<Record<Language, string>> = {};
  let imageId: MediaId | undefined;
  for (const language of LANGUAGES) {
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
    correct: correctKeys(question.v),
    q: await contentToDraft(question, (content) => content.q),
    ans,
  };
};
