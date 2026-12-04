import type { Store } from "tinybase";

import { normalizeSearchText } from "./corpus/search-text.ts";
import { contentFromRow } from "./custom-question-codec.ts";
import { isLanguage } from "./types.ts";
import type { Language, SearchResult, SearchSource } from "./types.ts";

interface StoredSearchTables {
  readonly meta: string;
  readonly content: string;
  readonly source: SearchSource;
}

const CUSTOM_TABLES: StoredSearchTables = {
  meta: "customQuestions",
  content: "customContent",
  source: "custom",
};

const EDIT_TABLES: StoredSearchTables = {
  meta: "questionEdits",
  content: "questionEditContent",
  source: "corpus",
};

const resolveSearchLanguage = (store: Store, lang?: Language): Language => {
  if (lang !== undefined) {
    return lang;
  }
  const stored = store.getValue("lang");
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

export const searchStoredQuestions = (
  query: string,
  store: Store,
  tables: StoredSearchTables,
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
  const activeLang = resolveSearchLanguage(store, lang);
  const terms = normalizedQuery.split(" ");
  const best = new Map<
    string,
    { readonly preference: number; readonly result: SearchResult }
  >();

  for (const rowId of store.getRowIds(tables.content)) {
    const decoded = contentFromRow(rowId, store.getRow(tables.content, rowId));
    if (decoded === undefined) {
      continue;
    }
    const search = store.getCell(tables.content, rowId, "search");
    if (typeof search !== "string") {
      continue;
    }
    const position = matchPosition(search, normalizedQuery, terms);
    if (position < 0) {
      continue;
    }
    const categoria = store.getCell(
      tables.meta,
      decoded.questionId,
      "categoria"
    );
    if (typeof categoria !== "string") {
      continue;
    }
    const storedPrimary = store.getCell(
      tables.meta,
      decoded.questionId,
      "primaryLang"
    );
    const primaryLang = isLanguage(storedPrimary)
      ? storedPrimary
      : decoded.lang;
    let preference = 2;
    if (decoded.lang === activeLang) {
      preference = 0;
    } else if (decoded.lang === primaryLang) {
      preference = 1;
    }
    const existing = best.get(decoded.questionId);
    if (
      existing === undefined ||
      preference < existing.preference ||
      (preference === existing.preference &&
        position < existing.result.position)
    ) {
      best.set(decoded.questionId, {
        preference,
        result: {
          id: decoded.questionId,
          categoria,
          text: decoded.content.q.text,
          lang: decoded.lang,
          source: tables.source,
          position,
        },
      });
    }
  }

  return [...best.values()]
    .map(({ result }) => result)
    .toSorted((left, right) =>
      left.position === right.position
        ? left.id.localeCompare(right.id)
        : left.position - right.position
    )
    .slice(0, cap);
};

export const searchCustom = (
  query: string,
  store: Store,
  lang?: Language,
  limit = 50
): SearchResult[] =>
  searchStoredQuestions(query, store, CUSTOM_TABLES, lang, limit);

export const searchQuestionEdits = (
  query: string,
  store: Store,
  lang?: Language,
  limit = 50
): SearchResult[] =>
  searchStoredQuestions(query, store, EDIT_TABLES, lang, limit);
