import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { categoriesSnapshot } from "@/lib/db/categories";
import type { StoredCategory } from "@/lib/db/categories";
import { hiddenCategoriesSnapshot } from "@/lib/db/hidden-categories";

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

const CategoriesSnapshot = Schema.Struct({
  visible: StoredCategories,
  hidden: StoredCategories,
});

const EMPTY_CATEGORIES: readonly StoredCategory[] = Object.freeze([]);

export class Categories extends Query.StreamService<Categories>()(
  "Categories",
  {
    success: CategoriesSnapshot,
    idleTimeToLive: Duration.zero,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildCategoriesStream() {
      const store = yield* UserStore;
      return () =>
        tableStream(store, ["categories", "hiddenCategories"], () => ({
          visible: categoriesSnapshot(store),
          hidden: hiddenCategoriesSnapshot(store),
        }));
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<Categories> {
    return Categories.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}

export const categoriesOf = (
  result: AsyncResult<typeof CategoriesSnapshot.Type, never>
): readonly StoredCategory[] =>
  result._tag === "Success" ? result.value.visible : EMPTY_CATEGORIES;

export const hiddenCategoriesOf = (
  result: AsyncResult<typeof CategoriesSnapshot.Type, never>
): readonly StoredCategory[] =>
  result._tag === "Success" ? result.value.hidden : EMPTY_CATEGORIES;
