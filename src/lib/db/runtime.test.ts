import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type {
  CrossTabChannel,
  CrossTabDocument,
  CrossTabMessage,
} from "./cross-tab.ts";
import { createStorePersistence } from "./persist.ts";
import { StoreRuntime } from "./runtime.ts";
import type { StoreRuntimeOptions } from "./runtime.ts";
import { createUserStore } from "./store.ts";

const tick = async (): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<null>();
  setTimeout(() => {
    resolve(null);
  }, 2);
  await promise;
};

const waitFor = async (
  predicate: () => boolean,
  attempts = 250
): Promise<void> => {
  if (predicate()) {
    return;
  }
  if (attempts <= 0) {
    throw new Error("The condition was not met in time.");
  }
  await tick();
  await waitFor(predicate, attempts - 1);
};

interface FakeChannel extends CrossTabChannel {
  readonly messages: CrossTabMessage[];
  readonly listenerCount: number;
}

const createFakeChannel = (events?: string[]): FakeChannel => {
  const listeners = new Set<(event: MessageEvent<unknown>) => void>();
  const messages: CrossTabMessage[] = [];
  return {
    messages,
    get listenerCount() {
      return listeners.size;
    },
    postMessage(message) {
      messages.push(message);
    },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      if (listeners.delete(listener)) {
        events?.push("cross-tab:stop");
      }
    },
  };
};

interface FakeDocument extends CrossTabDocument {
  readonly listenerCount: number;
}

const createFakeDocument = (): FakeDocument => {
  const listeners = new Set<() => void>();
  return {
    visibilityState: "visible",
    get listenerCount() {
      return listeners.size;
    },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  };
};

let databaseCount = 0;

const nextDatabaseName = (): string => {
  databaseCount += 1;
  return `urssur-runtime-test-${databaseCount}`;
};

const runRuntime = async <A, E>(
  options: StoreRuntimeOptions,
  effect: Effect.Effect<A, E, StoreRuntime>
): Promise<A> =>
  await Effect.runPromise(
    Effect.scoped(effect.pipe(Effect.provide(StoreRuntime.layerFor(options))))
  );

const progressRow = {
  questionId: "runtime-1",
  categoria: "a",
  verdict: "wrong",
  answeredAt: 1,
  attempts: 1,
};

describe("store runtime", () => {
  it("shares one runtime inside a scope", async () => {
    const shape = await runRuntime(
      { store: createUserStore(), dbName: nextDatabaseName() },
      Effect.gen(function* sharedRuntime() {
        const first = yield* StoreRuntime;
        const second = yield* StoreRuntime;
        return second === first;
      })
    );

    expect(shape).toBeTruthy();
  });

  it("persists user rows through disposal and opens them again", async () => {
    const dbName = nextDatabaseName();
    const store = createUserStore();

    await runRuntime(
      { store, dbName },
      Effect.sync(() => {
        store.setRow("progress", "runtime-1", progressRow);
      })
    );

    const reopened = createUserStore();
    const persistence = createStorePersistence(reopened, dbName);
    await persistence.ready;

    expect({ ...reopened.getRow("progress", "runtime-1") }).toStrictEqual(
      progressRow
    );
    expect(reopened.getValue("lang")).toBe("ro");

    await persistence.destroy();
  });

  it("starts cross-tab sync on acquire and stops it on release", async () => {
    const store = createUserStore();
    const channel = createFakeChannel();
    const document = createFakeDocument();

    await runRuntime(
      {
        store,
        dbName: nextDatabaseName(),
        crossTab: { channel, document },
      },
      Effect.gen(function* crossTabLifecycle() {
        const runtime = yield* StoreRuntime;
        expect(runtime.crossTab.stats).toStrictEqual({
          loads: 0,
          broadcasts: 0,
        });
        expect({
          channel: channel.listenerCount,
          document: document.listenerCount,
        }).toStrictEqual({ channel: 1, document: 2 });

        store.setRow("progress", "runtime-1", progressRow);
        yield* Effect.promise(async () => {
          await waitFor(() => channel.messages.length === 1);
        });
        expect(runtime.crossTab.stats.broadcasts).toBe(1);
      })
    );

    expect({
      channel: channel.listenerCount,
      document: document.listenerCount,
    }).toStrictEqual({ channel: 0, document: 0 });

    store.setRow("progress", "runtime-2", progressRow);
    await tick();
    expect(channel.messages).toHaveLength(1);
  });

  it("stops cross-tab before saving and destroying the persister on release", async () => {
    const dbName = nextDatabaseName();
    const store = createUserStore();
    const events: string[] = [];
    const channel = createFakeChannel(events);

    await runRuntime(
      {
        store,
        dbName,
        crossTab: { channel, document: createFakeDocument() },
        createPersistence: (target) => {
          const persistence = createStorePersistence(target, dbName);
          return {
            ...persistence,
            destroy: async () => {
              events.push("persister:destroy");
              await persistence.destroy();
              events.push("persister:destroyed");
            },
          };
        },
      },
      Effect.sync(() => {
        store.setRow("progress", "runtime-1", progressRow);
      })
    );

    expect(events).toStrictEqual([
      "cross-tab:stop",
      "persister:destroy",
      "persister:destroyed",
    ]);

    const reopened = createUserStore();
    const persistence = createStorePersistence(reopened, dbName);
    await persistence.ready;

    expect({ ...reopened.getRow("progress", "runtime-1") }).toStrictEqual(
      progressRow
    );

    await persistence.destroy();
  });
});
