import type { Store } from "tinybase";

import { normalizeSearchText } from "./corpus/search-text.ts";
import { contentFromRow } from "./custom-question-codec.ts";
import { isLanguage } from "./types.ts";
import type { Language, SearchResult } from "./types.ts";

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

export const searchCustom = (
  query: string,
  store: Store,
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
