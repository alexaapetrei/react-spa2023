import { Query } from "@effect/ui";
import { Duration, Effect, Schema } from "effect";

import { LANGUAGES, isRecord } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";
import { loadCategoria } from "@/lib/quiz-data";
import type { Catego } from "@/lib/quiz-types";

const isCategoria = (value: unknown): value is Catego =>
  isRecord(value) &&
  Object.values(value).every((questions) => Array.isArray(questions));

const Categoria = Schema.declare<Catego>(isCategoria);

export class LoadCategoria extends Query.Service<LoadCategoria>()(
  "LoadCategoria",
  {
    args: { language: Schema.Literals(LANGUAGES) },
    success: Categoria,
    error: Schema.String,
    staleTime: Duration.infinity,
  }
) {
  static readonly layer = this.toLayer(
    ({ language }: { readonly language: Language }) =>
      Effect.tryPromise({
        try: async () => await loadCategoria(language),
        catch: (cause) =>
          cause instanceof Error ? cause.message : String(cause),
      })
  );
}
