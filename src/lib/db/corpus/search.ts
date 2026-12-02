import type { Language, SearchResult } from "../types.ts";
import type { Corpus, CorpusEntry } from "./corpus.ts";
import { indexInCategory } from "./corpus.ts";
import { normalizeSearchText } from "./search-text.ts";

export const DEFAULT_SEARCH_LIMIT = 50;

type Ranked = SearchResult & { readonly number: number };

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

const compareRanked = (left: Ranked, right: Ranked): number =>
  left.position === right.position
    ? left.id.localeCompare(right.id)
    : left.position - right.position;

export const searchCorpus = (
  corpus: Corpus,
  query: string,
  lang: Language,
  limit = DEFAULT_SEARCH_LIMIT
): Ranked[] => {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length === 0) {
    return [];
  }
  const cap = Number.isFinite(limit) ? Math.floor(limit) : 0;
  if (cap <= 0) {
    return [];
  }
  const terms = normalizedQuery.split(" ");
  const ranked: Ranked[] = [];

  for (const entry of corpus.entries) {
    const position = matchPosition(entry.search, normalizedQuery, terms);
    if (position < 0) {
      continue;
    }
    ranked.push({
      id: entry.id,
      categoria: entry.categoria,
      text: entry.text,
      lang,
      source: "corpus",
      position,
      number: indexInCategory(corpus, entry.categoria, entry.id),
    });
  }

  return ranked.toSorted(compareRanked).slice(0, cap);
};

export const entryText = (entry: CorpusEntry): string => entry.text;
