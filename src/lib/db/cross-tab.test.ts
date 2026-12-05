import "fake-indexeddb/auto";
import { describe, expect, it } from "vite-plus/test";

import { startCrossTabSync } from "./cross-tab.ts";
import type { CrossTabChannel, CrossTabMessage } from "./cross-tab.ts";
import { createStorePersistence } from "./persist.ts";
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
  emit: (data: unknown) => void;
}

const createFakeChannel = (): FakeChannel => {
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
      listeners.delete(listener);
    },
    emit(data) {
      for (const listener of listeners) {
        listener(new MessageEvent("message", { data }));
      }
    },
  };
};

const progressRow = (
  questionId: string,
  verdict: string,
  answeredAt: number
) => ({
  questionId,
  categoria: "a",
  verdict,
  answeredAt,
  attempts: 1,
});

const openPair = async (dbName: string) => {
  const a = createUserStore();
  const aPersistence = createStorePersistence(a, dbName);
  await aPersistence.ready;
  const b = createUserStore();
  const bPersistence = createStorePersistence(b, dbName);
  await bPersistence.ready;
  return { a, aPersistence, b, bPersistence };
};

describe("cross-tab sync", () => {
  it("merges a row saved by another tab's persister", async () => {
    const dbName = "urssur-cross-tab-converge";
    const { a, aPersistence, b, bPersistence } = await openPair(dbName);
    const row = progressRow("q-1", "correct", 1);

    a.setRow("progress", "q-1", row);
    await aPersistence.persister.save();
    await bPersistence.persister.load();

    expect({ ...a.getRow("progress", "q-1") }).toStrictEqual(row);
    expect({ ...b.getRow("progress", "q-1") }).toStrictEqual(row);

    await aPersistence.destroy();
    await bPersistence.destroy();
  });

  it("keeps concurrent edits to different rows after both tabs save", async () => {
    const dbName = "urssur-cross-tab-concurrent";
    const { a, aPersistence, b, bPersistence } = await openPair(dbName);
    const aChannel = createFakeChannel();
    const bChannel = createFakeChannel();
    const aSync = startCrossTabSync(aPersistence, { channel: aChannel });
    const bSync = startCrossTabSync(bPersistence, { channel: bChannel });
    const rowA = progressRow("q-a", "correct", 1);
    const rowB = progressRow("q-b", "wrong", 2);

    a.setRow("progress", "q-a", rowA);
    await waitFor(() => aChannel.messages.length === 1);
    const [message] = aChannel.messages;
    bChannel.emit(message);
    await waitFor(() => b.hasRow("progress", "q-a"));

    b.setRow("progress", "q-b", rowB);
    await bPersistence.persister.save();

    const reopened = createUserStore();
    const reopenedPersistence = createStorePersistence(reopened, dbName);
    await reopenedPersistence.ready;

    expect({
      a: { ...reopened.getRow("progress", "q-a") },
      b: { ...reopened.getRow("progress", "q-b") },
    }).toStrictEqual({ a: rowA, b: rowB });

    aSync.stop();
    bSync.stop();
    await reopenedPersistence.destroy();
    await aPersistence.destroy();
    await bPersistence.destroy();
  });

  it("lets the later HLC write win for the same row", async () => {
    const dbName = "urssur-cross-tab-conflict";
    const { a, aPersistence, b, bPersistence } = await openPair(dbName);
    const earlier = progressRow("q-1", "wrong", 1);
    const later = progressRow("q-1", "correct", 2);

    a.setRow("progress", "q-1", earlier);
    await tick();
    await tick();
    b.setRow("progress", "q-1", later);
    await aPersistence.persister.save();
    await bPersistence.persister.save();

    await aPersistence.persister.load();

    expect({ ...a.getRow("progress", "q-1") }).toStrictEqual(later);
    expect({ ...b.getRow("progress", "q-1") }).toStrictEqual(later);

    const reopened = createUserStore();
    const reopenedPersistence = createStorePersistence(reopened, dbName);
    await reopenedPersistence.ready;
    expect({ ...reopened.getRow("progress", "q-1") }).toStrictEqual(later);

    await reopenedPersistence.destroy();
    await aPersistence.destroy();
    await bPersistence.destroy();
  });

  it("refreshes on a peer broadcast without rebroadcasting", async () => {
    const dbName = "urssur-cross-tab-broadcast";
    const { a, aPersistence, b, bPersistence } = await openPair(dbName);
    const aChannel = createFakeChannel();
    const bChannel = createFakeChannel();
    const aSync = startCrossTabSync(aPersistence, { channel: aChannel });
    const bSync = startCrossTabSync(bPersistence, { channel: bChannel });
    const row = progressRow("q-1", "correct", 1);

    a.setRow("progress", "q-1", row);
    await waitFor(() => aChannel.messages.length === 1);
    const [message] = aChannel.messages;

    expect({
      type: message.type,
      at: typeof message.at,
      broadcasts: aSync.stats.broadcasts,
    }).toStrictEqual({ type: "changed", at: "number", broadcasts: 1 });

    bChannel.emit(message);
    await waitFor(() => b.hasRow("progress", "q-1"));
    await tick();

    expect({
      loads: bSync.stats.loads,
      broadcasts: bSync.stats.broadcasts,
      sent: aChannel.messages.length,
    }).toStrictEqual({ loads: 1, broadcasts: 0, sent: 1 });

    bChannel.emit({ type: "changed", at: Date.now() });
    await waitFor(() => bSync.stats.loads === 2);
    await tick();

    expect({
      loads: bSync.stats.loads,
      broadcasts: bSync.stats.broadcasts,
      sent: aChannel.messages.length,
    }).toStrictEqual({ loads: 2, broadcasts: 0, sent: 1 });

    aSync.stop();
    bSync.stop();
    await aPersistence.destroy();
    await bPersistence.destroy();
  });

  it("stops listening after stop", async () => {
    const dbName = "urssur-cross-tab-stop";
    const store = createUserStore();
    const persistence = createStorePersistence(store, dbName);
    await persistence.ready;
    const channel = createFakeChannel();
    const sync = startCrossTabSync(persistence, { channel });

    expect(channel.listenerCount).toBe(1);
    sync.stop();
    sync.stop();
    expect(channel.listenerCount).toBe(0);

    store.setRow("progress", "q-1", progressRow("q-1", "correct", 1));
    await tick();

    const { loads } = sync.stats;
    channel.emit({ type: "changed", at: Date.now() });
    await tick();

    expect({
      loads: sync.stats.loads,
      broadcasts: sync.stats.broadcasts,
    }).toStrictEqual({ loads, broadcasts: 0 });
    expect(channel.messages).toHaveLength(0);

    await persistence.destroy();
  });
});
