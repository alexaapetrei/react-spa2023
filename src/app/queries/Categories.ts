import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { categoriesSnapshot } from "@/lib/db/categories";
import type { StoredCategory } from "@/lib/db/categories";
import { isRecord } from "@/lib/db/types";

import { tableStream } from "./table-stream.ts";

const isStoredCategories = (value: unknown): value is readonly StoredCategory[] =>
  Array.isArray(value) &&
  value.every(
    (item) =>
      isRecord(item) &&
      typeof item.id === "string" &&
      typeof item.builtIn === "boolean" &&
      isRecord(item.labels)
  );

const StoredCategories = Schema.declare(isStoredCategories);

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
