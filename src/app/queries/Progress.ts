import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { EMPTY_PROGRESS, progressSnapshot } from "@/lib/db/progress";
import type { QuizProgress } from "@/lib/db/progress";

import { tableStream } from "./table-stream.ts";

const QuizProgressSchema = Schema.Struct({
  corecte: Schema.Array(Schema.String),
  gresite: Schema.Array(Schema.String),
});

export class Progress extends Query.StreamService<Progress>()("Progress", {
  success: QuizProgressSchema,
  idleTimeToLive: Duration.zero,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildProgressStream() {
      const store = yield* UserStore;
      return () =>
        tableStream(store, ["progress"], () => progressSnapshot(store));
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<Progress> {
    return Progress.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}

export const progressOf = (
  result: AsyncResult<QuizProgress, never>
): QuizProgress => (result._tag === "Success" ? result.value : EMPTY_PROGRESS);
