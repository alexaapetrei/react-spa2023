import { Query } from "@effect/ui";
import { Duration, Effect, Schema } from "effect";

import { searchCorpus } from "@/lib/db/corpus/search";
import { searchCustom } from "@/lib/db/custom-search";
import { LANGUAGES } from "@/lib/db/types";
import type { Language, SearchResult } from "@/lib/db/types";
import { corpusSize } from "@/lib/quiz-data";

const SearchResultSchema = Schema.Struct({
  id: Schema.String,
  categoria: Schema.String,
  text: Schema.String,
  lang: Schema.Literals(LANGUAGES),
  source: Schema.Literals(["corpus", "custom"]),
  position: Schema.Number,
});

const RESULT_LIMIT = 40;

export const searchAll = (
  query: string,
  language: Language,
  limit = RESULT_LIMIT
): SearchResult[] => {
  const cap = Number.isFinite(limit) ? Math.floor(limit) : 0;
  if (cap <= 0) {
    return [];
  }
  const merged = [
    ...searchCorpus(query, language, cap),
    ...searchCustom(query, language, cap),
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
    .toSorted((left, right) => left.position - right.position)
    .slice(0, cap);
};

export const groupByCategoria = (
  results: readonly SearchResult[]
): { readonly categoria: string; readonly results: SearchResult[] }[] => {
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
  static readonly layer = this.toLayer(({ language, query }) =>
    Effect.tryPromise({
      try: async () => {
        await corpusSize();
        return searchAll(query, language);
      },
      catch: (cause) =>
        cause instanceof Error ? cause.message : String(cause),
    })
  );
}
