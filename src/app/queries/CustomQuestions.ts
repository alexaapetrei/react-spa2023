import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { customQuestionsSnapshot } from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { isRecord } from "@/lib/db/types";

import { tableStream } from "./table-stream.ts";

const isStoredCustomQuestions = (
  value: unknown
): value is readonly StoredCustomQuestion[] =>
  Array.isArray(value) &&
  value.every(
    (item: unknown) =>
      isRecord(item) &&
      typeof item.id === "string" &&
      typeof item.categoria === "string"
  );

const StoredCustomQuestions = Schema.declare(isStoredCustomQuestions);

const EMPTY_CUSTOM_QUESTIONS: readonly StoredCustomQuestion[] = Object.freeze(
  []
);

export class CustomQuestions extends Query.StreamService<CustomQuestions>()(
  "CustomQuestions",
  {
    success: StoredCustomQuestions,
    idleTimeToLive: Duration.zero,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildCustomQuestionsStream() {
      const store = yield* UserStore;
      return () =>
        tableStream(store, ["customQuestions", "customContent"], () =>
          customQuestionsSnapshot(store)
        );
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<CustomQuestions> {
    return CustomQuestions.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}

export const customQuestionsOf = (
  result: AsyncResult<readonly StoredCustomQuestion[]>
): readonly StoredCustomQuestion[] =>
  result._tag === "Success" ? result.value : EMPTY_CUSTOM_QUESTIONS;
