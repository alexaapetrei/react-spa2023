import { useSyncExternalStore } from "react";
import type { Row, Store } from "tinybase";

import { normalizeSearchText } from "./corpus/search-text.ts";
import {
  collectDraftImages,
  contentFromRow,
  contentRow,
  metaFromRow,
  questionRow,
  storedFromDraft,
  validateDraft,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { customContentRowId } from "./keys.ts";
import { putMedia } from "./media.ts";
import { userStore } from "./store.ts";
import { LANGUAGES, isLanguage } from "./types.ts";
import type {
  CustomQuestionDraft,
  Language,
  MediaId,
  SearchResult,
  Verdict,
} from "./types.ts";

export { toQuizQuestion } from "./custom-question-codec.ts";
export type { StoredCustomQuestion } from "./custom-question-codec.ts";

const EMPTY: readonly StoredCustomQuestion[] = Object.freeze([]);

const randomSuffix = (): string => Math.random().toString(36).slice(2, 8);

const newQuestionId = (
  categoria: string,
  createdAt: number,
  index: number
): string =>
  `${categoria}-custom-${createdAt.toString(36)}-${index}-${randomSuffix()}`;

const rekeyedQuestionId = (categoria: string, at: number): string =>
  `${categoria}-custom-${at.toString(36)}-${randomSuffix()}`;

const explicitId = (draft: CustomQuestionDraft): string | undefined =>
  typeof draft.id === "string" && draft.id.length > 0 ? draft.id : undefined;

const explicitCreatedAt = (value: number | undefined): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const assertNoIdConflicts = (
  drafts: readonly CustomQuestionDraft[],
  store: Store
): void => {
  const claimed = new Set<string>();
  for (const draft of drafts) {
    const id = explicitId(draft);
    if (id === undefined) {
      continue;
    }
    if (claimed.has(id)) {
      throw new Error(
        `The question id "${id}" is used more than once in this batch.`
      );
    }
    if (store.hasRow("customQuestions", id)) {
      throw new Error(`A question with the id "${id}" already exists.`);
    }
    claimed.add(id);
  }
};

const resolveMedia = async (
  drafts: readonly CustomQuestionDraft[]
): Promise<Map<Blob, MediaId>> => {
  const images = collectDraftImages(drafts);
  const entries = await Promise.all(
    images.map(async (image) => [image, await putMedia(image)] as const)
  );
  return new Map(entries);
};

interface QuestionCache {
  questions: readonly StoredCustomQuestion[] | undefined;
  listeners: Set<() => void>;
}

const caches = new WeakMap<Store, QuestionCache>();

const compareQuestions = (
  left: StoredCustomQuestion,
  right: StoredCustomQuestion
): number => {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt - right.createdAt;
  }
  if (left.id === right.id) {
    return 0;
  }
  return left.id < right.id ? -1 : 1;
};

const deriveQuestions = (store: Store): readonly StoredCustomQuestion[] => {
  const questions = new Map<string, StoredCustomQuestion>();
  for (const [rowId, row] of Object.entries(
    store.getTable("customQuestions")
  )) {
    const meta = metaFromRow(row);
    if (meta === undefined) {
      continue;
    }
    questions.set(rowId, { id: rowId, ...meta, content: {} });
  }
  if (questions.size === 0) {
    return EMPTY;
  }
  for (const [rowId, row] of Object.entries(store.getTable("customContent"))) {
    const decoded = contentFromRow(rowId, row);
    if (decoded === undefined) {
      continue;
    }
    const question = questions.get(decoded.questionId);
    if (question === undefined) {
      continue;
    }
    question.content[decoded.lang] = decoded.content;
  }
  return [...questions.values()].toSorted(compareQuestions);
};

const cacheFor = (store: Store): QuestionCache => {
  const existing = caches.get(store);
  if (existing !== undefined) {
    return existing;
  }
  const cache: QuestionCache = { questions: undefined, listeners: new Set() };
  caches.set(store, cache);
  const invalidate = (): void => {
    cache.questions = undefined;
    for (const listener of cache.listeners) {
      listener();
    }
  };
  store.addTableListener("customQuestions", invalidate);
  store.addTableListener("customContent", invalidate);
  return cache;
};

export const customQuestionsSnapshot = (
  store: Store = userStore()
): readonly StoredCustomQuestion[] => {
  const cache = cacheFor(store);
  cache.questions ??= deriveQuestions(store);
  return cache.questions;
};

interface QuestionAccessors {
  subscribe: (listener: () => void) => () => void;
  snapshot: () => readonly StoredCustomQuestion[];
}

const accessors = new WeakMap<Store, QuestionAccessors>();

const accessorsFor = (store: Store): QuestionAccessors => {
  const existing = accessors.get(store);
  if (existing !== undefined) {
    return existing;
  }
  const { listeners } = cacheFor(store);
  const next: QuestionAccessors = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => customQuestionsSnapshot(store),
  };
  accessors.set(store, next);
  return next;
};

const emptySnapshot = (): readonly StoredCustomQuestion[] => EMPTY;

export const useCustomQuestions = (
  store: Store = userStore()
): readonly StoredCustomQuestion[] => {
  const { subscribe, snapshot } = accessorsFor(store);
  return useSyncExternalStore(subscribe, snapshot, emptySnapshot);
};

const resolveSearchLanguage = (lang?: Language): Language => {
  if (lang !== undefined) {
    return lang;
  }
  const stored = userStore().getValue("lang");
  return isLanguage(stored) ? stored : "ro";
};

const matchPosition = (
  text: string,
  query: string,
  terms: readonly string[]
): number => {
  const direct = text.indexOf(query);
  if (direct !== -1) {
    return direct;
  }
  let first = -1;
  for (const term of terms) {
    const index = text.indexOf(term);
    if (index === -1) {
      return -1;
    }
    if (first < 0 || index < first) {
      first = index;
    }
  }
  return first;
};

export const searchCustom = (
  query: string,
  lang?: Language,
  limit = 50
): SearchResult[] => {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length === 0) {
    return [];
  }
  const cap = Number.isFinite(limit) ? Math.floor(limit) : 0;
  if (cap <= 0) {
    return [];
  }
  const activeLang = resolveSearchLanguage(lang);
  const terms = normalizedQuery.split(" ");
  const store = userStore();
  const ranked: SearchResult[] = [];

  for (const rowId of store.getRowIds("customContent")) {
    const decoded = contentFromRow(rowId, store.getRow("customContent", rowId));
    if (decoded === undefined || decoded.lang !== activeLang) {
      continue;
    }
    const search = store.getCell("customContent", rowId, "search");
    if (typeof search !== "string") {
      continue;
    }
    const position = matchPosition(search, normalizedQuery, terms);
    if (position < 0) {
      continue;
    }
    const categoria = store.getCell(
      "customQuestions",
      decoded.questionId,
      "categoria"
    );
    if (typeof categoria !== "string") {
      continue;
    }
    ranked.push({
      id: decoded.questionId,
      categoria,
      text: decoded.content.q.text,
      lang: activeLang,
      source: "custom",
      position,
    });
  }

  return ranked
    .toSorted((left, right) =>
      left.position === right.position
        ? left.id.localeCompare(right.id)
        : left.position - right.position
    )
    .slice(0, cap);
};

const writeQuestion = (store: Store, question: StoredCustomQuestion): void => {
  store.setRow("customQuestions", question.id, questionRow(question));
  for (const lang of LANGUAGES) {
    const content = question.content[lang];
    if (content === undefined) {
      continue;
    }
    store.setRow(
      "customContent",
      customContentRowId(question.id, lang),
      contentRow(question.id, lang, content)
    );
  }
};

const deleteQuestion = (store: Store, id: string): void => {
  store.delRow("customQuestions", id);
  for (const lang of LANGUAGES) {
    store.delRow("customContent", customContentRowId(id, lang));
  }
};

const isVerdict = (value: unknown): value is Verdict =>
  value === "correct" || value === "wrong";

const moveProgress = (
  store: Store,
  from: string,
  to: string,
  categoria: string
): void => {
  if (!store.hasRow("progress", from)) {
    return;
  }
  const row = store.getRow("progress", from);
  const next: Row = { questionId: to, categoria };
  if (isVerdict(row.verdict)) {
    next.verdict = row.verdict;
  }
  if (typeof row.answeredAt === "number") {
    next.answeredAt = row.answeredAt;
  }
  if (typeof row.attempts === "number") {
    next.attempts = row.attempts;
  }
  store.setRow("progress", to, next);
  store.delRow("progress", from);
};

export const addCustomQuestion = async (
  draft: CustomQuestionDraft,
  store: Store = userStore()
): Promise<StoredCustomQuestion> => {
  const [question] = await addCustomQuestions([draft], store);
  return question;
};

export const addCustomQuestions = async (
  drafts: readonly CustomQuestionDraft[],
  store: Store = userStore()
): Promise<StoredCustomQuestion[]> => {
  for (const draft of drafts) {
    validateDraft(draft);
  }
  assertNoIdConflicts(drafts, store);
  const mediaIds = await resolveMedia(drafts);
  const now = Date.now();
  const questions = drafts.map((draft, index) => {
    const createdAt = explicitCreatedAt(draft.createdAt) ?? now;
    return storedFromDraft({
      id: explicitId(draft) ?? newQuestionId(draft.categoria, createdAt, index),
      draft,
      createdAt,
      updatedAt: createdAt,
      mediaIds,
    });
  });
  if (questions.length === 0) {
    return questions;
  }
  store.transaction(() => {
    for (const question of questions) {
      writeQuestion(store, question);
    }
  });
  return questions;
};

export const updateCustomQuestion = async (
  id: string,
  draft: CustomQuestionDraft,
  store: Store = userStore()
): Promise<StoredCustomQuestion | undefined> => {
  validateDraft(draft);
  const existing = customQuestionsSnapshot(store).find(
    (question) => question.id === id
  );
  if (existing === undefined) {
    return undefined;
  }
  const mediaIds = await resolveMedia([draft]);
  const updatedAt = Date.now();
  const nextId =
    existing.categoria === draft.categoria
      ? id
      : rekeyedQuestionId(draft.categoria, updatedAt);
  const updated = storedFromDraft({
    id: nextId,
    draft,
    createdAt: existing.createdAt,
    updatedAt,
    mediaIds,
  });
  store.transaction(() => {
    if (nextId !== id) {
      moveProgress(store, id, nextId, draft.categoria);
    }
    deleteQuestion(store, id);
    writeQuestion(store, updated);
  });
  return updated;
};

export const removeCustomQuestion = (
  id: string,
  store: Store = userStore()
): Promise<void> => {
  store.transaction(() => {
    deleteQuestion(store, id);
  });
  return Promise.resolve();
};
