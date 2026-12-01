import { useDeferredValue, useMemo, useSyncExternalStore } from "react";

import { searchCorpus } from "@/lib/db/corpus/search";
import { searchCustom } from "@/lib/db/custom-questions";
import { corpusStore, userStore } from "@/lib/db/store";
import type { Language, SearchResult } from "@/lib/db/types";

export const DEFAULT_SEARCH_LIMIT = 40;

export const searchQuestions = (
  query: string,
  lang: Language,
  limit = DEFAULT_SEARCH_LIMIT
): SearchResult[] => {
  const cap = Number.isFinite(limit) ? Math.floor(limit) : 0;
  if (cap <= 0) {
    return [];
  }
  const merged = [
    ...searchCorpus(query, lang, cap),
    ...searchCustom(query, lang, cap),
  ];
  const seen = new Set<string>();
  const unique: SearchResult[] = [];
  for (const result of merged) {
    const key = `${result.source}:${result.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(result);
  }
  return unique
    .sort((left, right) => left.position - right.position)
    .slice(0, cap);
};

let storeVersion = 0;

const subscribeToSearchStores = (listener: () => void): (() => void) => {
  const corpus = corpusStore();
  const user = userStore();
  const notify = (): void => {
    storeVersion += 1;
    listener();
  };
  const corpusListener = corpus.addTableListener("questions", notify);
  const customQuestionsListener = user.addTableListener(
    "customQuestions",
    notify
  );
  const customContentListener = user.addTableListener("customContent", notify);
  return () => {
    corpus.delListener(corpusListener);
    user.delListener(customQuestionsListener);
    user.delListener(customContentListener);
  };
};

const getStoreVersion = (): number => storeVersion;

const getServerStoreVersion = (): number => 0;

export const useSearch = (
  query: string,
  lang: Language
): { results: SearchResult[]; isPending: boolean } => {
  const deferredQuery = useDeferredValue(query);
  const version = useSyncExternalStore(
    subscribeToSearchStores,
    getStoreVersion,
    getServerStoreVersion
  );
  const results = useMemo(
    () => searchQuestions(deferredQuery, lang),
    [deferredQuery, lang, version]
  );
  return { results, isPending: query !== deferredQuery };
};

export const groupByCategoria = (
  results: readonly SearchResult[]
): { categoria: string; results: SearchResult[] }[] => {
  const groups = new Map<string, SearchResult[]>();
  for (const result of results) {
    const bucket = groups.get(result.categoria);
    if (bucket === undefined) {
      groups.set(result.categoria, [result]);
    } else {
      bucket.push(result);
    }
  }
  return [...groups].map(([categoria, grouped]) => ({
    categoria,
    results: grouped,
  }));
};
