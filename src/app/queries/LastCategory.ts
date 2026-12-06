import { Query } from "@effect/ui";
import { Duration, Effect, Layer, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";

import { UserStore } from "@/app/services/user-store.ts";
import { LAST_CATEGORY_VALUE, lastCategory } from "@/lib/db/last-category";

import { valueStream } from "./value-stream.ts";

export class LastCategory extends Query.StreamService<LastCategory>()(
  "LastCategory",
  {
    success: Schema.String,
    idleTimeToLive: Duration.zero,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildLastCategoryStream() {
      const store = yield* UserStore;
      return () =>
        valueStream(store, LAST_CATEGORY_VALUE, () => lastCategory(store));
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<LastCategory> {
    return LastCategory.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}

export const lastCategoryOf = (result: AsyncResult<string>): string =>
  result._tag === "Success" ? result.value : "";
