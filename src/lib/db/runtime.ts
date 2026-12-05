import { Context, Effect, Layer } from "effect";
import type { Scope } from "effect";
import type { MergeableStore } from "tinybase";

import { startCrossTabSync } from "./cross-tab.ts";
import type { CrossTabSync, CrossTabSyncOptions } from "./cross-tab.ts";
import { createStorePersistence } from "./persist.ts";
import type { StorePersistence } from "./persist.ts";
import { userStore } from "./store.ts";

export const USER_DB_NAME = "urssur-user-v1";

export interface StoreRuntimeShape {
  readonly store: MergeableStore;
  readonly persistence: StorePersistence;
  readonly crossTab: CrossTabSync;
}

export interface StoreRuntimeOptions {
  readonly store?: MergeableStore;
  readonly dbName?: string;
  readonly crossTab?: CrossTabSyncOptions;
  readonly createPersistence?: (store: MergeableStore) => StorePersistence;
}

const openRuntime = (
  options: StoreRuntimeOptions
): Effect.Effect<StoreRuntimeShape, never, Scope.Scope> =>
  Effect.gen(function* openStoreRuntime() {
    const store = options.store ?? userStore();
    const createPersistence =
      options.createPersistence ??
      ((target: MergeableStore) =>
        createStorePersistence(target, options.dbName ?? USER_DB_NAME));
    const persistence = yield* Effect.acquireRelease(
      Effect.sync(() => createPersistence(store)),
      (open) =>
        Effect.promise(async () => {
          await open.destroy();
        })
    );
    yield* Effect.promise(async () => {
      await persistence.ready;
    });
    const crossTab = yield* Effect.acquireRelease(
      Effect.sync(() => startCrossTabSync(persistence, options.crossTab)),
      (sync) =>
        Effect.sync(() => {
          sync.stop();
        })
    );
    return { store, persistence, crossTab };
  });

export class StoreRuntime extends Context.Service<
  StoreRuntime,
  StoreRuntimeShape
>()("StoreRuntime") {
  static readonly layer = Layer.effect(StoreRuntime, openRuntime({}));

  static layerFor(
    options: StoreRuntimeOptions = {}
  ): Layer.Layer<StoreRuntime> {
    return Layer.effect(StoreRuntime, openRuntime(options));
  }
}

export { userStore } from "./store.ts";
