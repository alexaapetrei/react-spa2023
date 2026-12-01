import type { MergeableStore, Store } from "tinybase";
import { createIndexedDbPersister } from "tinybase/persisters/persister-indexed-db";
import type { IndexedDbPersister } from "tinybase/persisters/persister-indexed-db";

export interface StorePersistence {
  readonly store: Store | MergeableStore;
  readonly persister: IndexedDbPersister;
  readonly ready: Promise<void>;
  readonly destroy: () => Promise<void>;
}

const ignoreError = (): undefined => undefined;

export const createStorePersistence = (
  store: Store | MergeableStore,
  dbName: string
): StorePersistence => {
  const persister = createIndexedDbPersister(store, dbName);
  const initialContent = store.getContent();
  const ready = (async () => {
    await persister.startAutoPersisting(initialContent);
    await persister.stopAutoLoad();
  })();
  let destroyed = false;
  return {
    store,
    persister,
    ready,
    destroy: async () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      await ready.catch(ignoreError);
      await persister.stopAutoPersisting().catch(ignoreError);
      await persister.save().catch(ignoreError);
      await persister.destroy().catch(ignoreError);
    },
  };
};
