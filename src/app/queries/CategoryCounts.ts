import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore, Store } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { customQuestionsSnapshot } from "@/lib/db/custom-questions";

import { tableStream } from "./table-stream.ts";

const CategoryCount = Schema.Struct({
  id: Schema.String,
  count: Schema.Number,
});

const CategoryCounts = Schema.Array(CategoryCount);

type CategoryCount = typeof CategoryCount.Type;

const EMPTY_COUNTS: readonly CategoryCount[] = Object.freeze([]);

const countsSnapshot = (store: Store): readonly CategoryCount[] => {
  const counts: Record<string, number> = {};
  for (const question of customQuestionsSnapshot(store)) {
    counts[question.categoria] = (counts[question.categoria] ?? 0) + 1;
  }
  return Object.entries(counts).map(([id, count]) => ({ id, count }));
};

export class CategoryCountsQuery extends Query.StreamService<CategoryCountsQuery>()(
  "CategoryCounts",
  {
    success: CategoryCounts,
    idleTimeToLive: Duration.zero,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildCategoryCountsStream() {
      const store = yield* UserStore;
      return () =>
        tableStream(store, ["customQuestions"], () => countsSnapshot(store));
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<CategoryCountsQuery> {
    return CategoryCountsQuery.layer.pipe(
      Layer.provide(UserStore.layerFor(store))
    );
  }
}

export const categoryCountsOf = (
  result: AsyncResult<readonly CategoryCount[], never>
): readonly CategoryCount[] =>
  result._tag === "Success" ? result.value : EMPTY_COUNTS;
