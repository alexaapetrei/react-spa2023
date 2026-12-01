import { createStorePersistence } from "./persist.ts";
import type { StorePersistence } from "./persist.ts";
import { corpusStore, userStore } from "./store.ts";

export const CORPUS_DB_NAME = "urssur-corpus-v1";

export const USER_DB_NAME = "urssur-user-v1";

interface StoreRuntime {
  readonly ready: Promise<void>;
  readonly dispose: () => Promise<void>;
}

const ignoreError = (): undefined => undefined;

let current: StoreRuntime | undefined;

const startRuntime = (): StoreRuntime => {
  const persistences: StorePersistence[] = [];
  let disposePromise: Promise<void> | undefined;

  const ready = (async (): Promise<void> => {
    if (typeof window === "undefined") {
      return;
    }
    persistences.push(
      createStorePersistence(corpusStore(), CORPUS_DB_NAME),
      createStorePersistence(userStore(), USER_DB_NAME)
    );
    await Promise.all(persistences.map((persistence) => persistence.ready));
  })();
  void ready.catch(ignoreError);

  const runtime: StoreRuntime = {
    ready,
    dispose: async () => {
      disposePromise ??= (async () => {
        await ready.catch(ignoreError);
        await Promise.all(
          persistences.map((persistence) => persistence.destroy())
        );
        if (current === runtime) {
          current = undefined;
        }
      })();
      await disposePromise;
    },
  };

  return runtime;
};

const runtime = (): StoreRuntime => (current ??= startRuntime());

export const ready = (): Promise<void> => runtime().ready;

export const dispose = async (): Promise<void> => {
  const active = current;
  if (active === undefined) {
    return;
  }
  await active.dispose();
  if (current === active) {
    current = undefined;
  }
};

export const subscribeReady = (listener: () => void): (() => void) => {
  let active = true;
  const notify = async (): Promise<void> => {
    try {
      await ready();
    } catch {
      return;
    }
    if (active) {
      listener();
    }
  };
  void notify();
  return () => {
    active = false;
  };
};

export { corpusStore, userStore } from "./store.ts";
