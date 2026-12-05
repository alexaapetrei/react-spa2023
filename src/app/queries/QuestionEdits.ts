import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { questionEditsSnapshot } from "@/lib/db/question-edits";
import type { StoredQuestionEdit } from "@/lib/db/question-edits";
import { isRecord } from "@/lib/db/types";

import { tableStream } from "./table-stream.ts";

const isStoredQuestionEdits = (
  value: unknown
): value is readonly StoredQuestionEdit[] =>
  Array.isArray(value) &&
  value.every(
    (item: unknown) =>
      isRecord(item) &&
      typeof item.id === "string" &&
      typeof item.categoria === "string"
  );

const StoredQuestionEdits = Schema.declare(isStoredQuestionEdits);

const EMPTY_EDITS: readonly StoredQuestionEdit[] = Object.freeze([]);

export class QuestionEdits extends Query.StreamService<QuestionEdits>()(
  "QuestionEdits",
  {
    success: StoredQuestionEdits,
    idleTimeToLive: Duration.zero,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildQuestionEditsStream() {
      const store = yield* UserStore;
      return () =>
        tableStream(store, ["questionEdits", "questionEditContent"], () =>
          questionEditsSnapshot(store)
        );
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<QuestionEdits> {
    return QuestionEdits.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}

export const questionEditsOf = (
  result: AsyncResult<readonly StoredQuestionEdit[]>
): readonly StoredQuestionEdit[] =>
  result._tag === "Success" ? result.value : EMPTY_EDITS;
