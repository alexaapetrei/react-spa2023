import { Query } from "@effect/ui";
import { Duration, Effect, Schema } from "effect";
import type { Store } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { indexInCategory, loadCorpus } from "@/lib/db/corpus/corpus";
import type { Corpus } from "@/lib/db/corpus/corpus";
import { searchCorpus } from "@/lib/db/corpus/search";
import { searchCustom, searchQuestionEdits } from "@/lib/db/custom-search";
import { editedQuestionIds } from "@/lib/db/question-edits";
import { LANGUAGES } from "@/lib/db/types";
import type { Language, SearchResult } from "@/lib/db/types";

export type SearchHit = SearchResult & { readonly number: number };

const SearchResultSchema = Schema.Struct({
  id: Schema.String,
  categoria: Schema.String,
  text: Schema.String,
  lang: Schema.Literals(LANGUAGES),
  source: Schema.Literals(["corpus", "custom"]),
  position: Schema.Number,
  number: Schema.Number,
});

export const SEARCH_RESULT_LIMIT = 40;

const customNumberOf = (
  corpus: Corpus,
  result: SearchResult,
  custom: readonly SearchResult[]
): number =>
  (corpus.totals.get(result.categoria) ?? 0) +
  Math.max(
    0,
    custom.findIndex(
      (entry) => entry.categoria === result.categoria && entry.id === result.id
    )
  );

export const searchAll = async (
  query: string,
  language: Language,
  store: Store,
  limit = SEARCH_RESULT_LIMIT
): Promise<readonly SearchHit[]> => {
  const cap = Number.isFinite(limit) ? Math.floor(limit) : 0;
  if (cap <= 0) {
    return [];
  }
  const corpus = await loadCorpus(language);
  const editedIds = editedQuestionIds(store);
  const found = searchCorpus(corpus, query, language, cap).filter(
    (result) => !editedIds.has(result.id)
  );
  const edited = searchQuestionEdits(query, store, language, cap).filter(
    (result) =>
      (corpus.catego[result.categoria] ?? []).some(
        (question) => question.id === result.id
      )
  );
  const custom = searchCustom(query, store, language, cap);

  const seen = new Set<string>();
  const merged: SearchHit[] = [];
  for (const result of found) {
    const key = `${result.source}:${result.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push({
      ...result,
      number: indexInCategory(corpus, result.categoria, result.id),
    });
  }
  for (const result of edited) {
    const key = `${result.source}:${result.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push({
      ...result,
      number: indexInCategory(corpus, result.categoria, result.id),
    });
  }
  for (const result of custom) {
    const key = `${result.source}:${result.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push({
      ...result,
      number: customNumberOf(corpus, result, custom),
    });
  }

  return merged
    .toSorted((left, right) => left.position - right.position)
    .slice(0, cap);
};

export class SearchQuestions extends Query.Service<SearchQuestions>()(
  "search/SearchQuestions",
  {
    args: {
      query: Schema.String,
      language: Schema.Literals(LANGUAGES),
      revision: Schema.Number,
    },
    success: Schema.Array(SearchResultSchema),
    error: Schema.String,
    staleTime: Duration.infinity,
  }
) {
  static readonly layer = this.toLayer(
    ({
      query,
      language,
    }: {
      readonly query: string;
      readonly language: Language;
    }) =>
      Effect.gen(function* search() {
        const store = yield* UserStore;
        return yield* Effect.tryPromise({
          try: async () => await searchAll(query, language, store),
          catch: (cause) =>
            cause instanceof Error ? cause.message : String(cause),
        });
      })
  );
}

export const groupByCategoria = (
  results: readonly SearchHit[]
): { categoria: string; results: SearchHit[] }[] => {
  const groups = new Map<string, SearchHit[]>();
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
