import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { categoriesSnapshot } from "@/lib/db/categories";
import type { StoredCategory } from "@/lib/db/categories";

import { tableStream } from "./table-stream.ts";

const CategoryLabels = Schema.Struct({
  ro: Schema.optionalKey(Schema.String),
  en: Schema.optionalKey(Schema.String),
  de: Schema.optionalKey(Schema.String),
  hu: Schema.optionalKey(Schema.String),
});

const StoredCategories = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    labels: CategoryLabels,
    builtIn: Schema.Boolean,
  })
);

const EMPTY_CATEGORIES: readonly StoredCategory[] = Object.freeze([]);

export class Categories extends Query.StreamService<Categories>()("Categories", {
  success: StoredCategories,
  idleTimeToLive: Duration.zero,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildCategoriesStream() {
      const store = yield* UserStore;
      return () =>
        tableStream(store, ["categories", "hiddenCategories"], () =>
          categoriesSnapshot(store)
        );
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<Categories> {
    return Categories.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}

export const categoriesOf = (
  result: AsyncResult<readonly StoredCategory[], never>
): readonly StoredCategory[] =>
  result._tag === "Success" ? result.value : EMPTY_CATEGORIES;
