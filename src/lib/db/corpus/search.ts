import type { CellOrUndefined } from "tinybase";

import { corpusStore, userStore } from "../store.ts";
import { isLanguage } from "../types.ts";
import type { Language, SearchResult } from "../types.ts";
import { normalizeSearchText } from "./search-text.ts";

export const DEFAULT_SEARCH_LIMIT = 50;

type RankedResult = SearchResult & { active: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const resolveLanguage = (lang?: Language): Language => {
  if (lang !== undefined) {
    return lang;
  }
  const stored = userStore().getValue("lang");
  return isLanguage(stored) ? stored : "ro";
};

const questionText = (content: CellOrUndefined): string => {
  if (!isRecord(content) || typeof content.q !== "string") {
    return "";
  }
  return content.q;
};

const contentSearchText = (
  content: CellOrUndefined,
  categoria: string
): string => {
  if (!isRecord(content)) {
    return normalizeSearchText(categoria);
  }
  const q = typeof content.q === "string" ? content.q : "";
  const answers = isRecord(content.ans)
    ? Object.values(content.ans)
        .filter((answer): answer is string => typeof answer === "string")
        .join(" ")
    : "";
  return normalizeSearchText(`${q} ${answers} ${categoria}`);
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

const compareRanked = (left: RankedResult, right: RankedResult): number => {
  if (left.active !== right.active) {
    return left.active ? -1 : 1;
  }
  if (left.position !== right.position) {
    return left.position - right.position;
  }
  return left.id.localeCompare(right.id);
};

export const searchCorpus = (
  query: string,
  lang?: Language,
  limit = DEFAULT_SEARCH_LIMIT
): SearchResult[] => {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length === 0) {
    return [];
  }
  const cap = Number.isFinite(limit) ? Math.floor(limit) : 0;
  if (cap <= 0) {
    return [];
  }
  const activeLang = resolveLanguage(lang);
  const terms = normalizedQuery.split(" ");
  const store = corpusStore();
  const ranked: RankedResult[] = [];

  for (const id of store.getRowIds("questions")) {
    const search = store.getCell("questions", id, "search");
    if (typeof search !== "string") {
      continue;
    }
    const searchPosition = matchPosition(search, normalizedQuery, terms);
    if (searchPosition < 0) {
      continue;
    }
    const categoria = store.getCell("questions", id, "categoria");
    const category = typeof categoria === "string" ? categoria : "";
    const activeContent = store.getCell("questions", id, activeLang);
    const activePosition = matchPosition(
      contentSearchText(activeContent, category),
      normalizedQuery,
      terms
    );
    const text =
      questionText(activeContent) ||
      questionText(store.getCell("questions", id, "ro"));
    ranked.push({
      id,
      categoria: category,
      text,
      lang: activeLang,
      source: "corpus",
      position: activePosition >= 0 ? activePosition : searchPosition,
      active: activePosition >= 0,
    });
  }

  return ranked
    .sort(compareRanked)
    .slice(0, cap)
    .map(({ active: _active, ...result }) => result);
};
