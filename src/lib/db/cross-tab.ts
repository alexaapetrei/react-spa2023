import type { Changes } from "tinybase";

import type { StorePersistence } from "./persist.ts";

export const CROSS_TAB_CHANNEL_NAME = "urssur-user-store";

export const CROSS_TAB_MESSAGE_TYPE = "changed";

export interface CrossTabMessage {
  readonly type: typeof CROSS_TAB_MESSAGE_TYPE;
  readonly at: number;
}

export interface CrossTabChannel {
  postMessage: (message: CrossTabMessage) => void;
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent<unknown>) => void
  ) => void;
  removeEventListener: (
    type: "message",
    listener: (event: MessageEvent<unknown>) => void
  ) => void;
  close?: () => void;
}

export interface CrossTabDocument {
  readonly visibilityState: string;
  addEventListener: (
    type: "visibilitychange" | "pageshow",
    listener: () => void
  ) => void;
  removeEventListener: (
    type: "visibilitychange" | "pageshow",
    listener: () => void
  ) => void;
}

export interface CrossTabSyncOptions {
  readonly channel?: CrossTabChannel;
  readonly document?: CrossTabDocument;
  readonly now?: () => number;
}

export interface CrossTabSyncStats {
  loads: number;
  broadcasts: number;
}

export interface CrossTabSync {
  readonly stop: () => void;
  readonly stats: CrossTabSyncStats;
}

const ignore = (): undefined => undefined;

const hasChanges = ([tables, values]: Changes): boolean =>
  Object.keys(tables).length > 0 || Object.keys(values).length > 0;

const isCrossTabDocument = (value: unknown): value is CrossTabDocument =>
  typeof value === "object" &&
  value !== null &&
  "visibilityState" in value &&
  "addEventListener" in value &&
  typeof value.addEventListener === "function";

const asCrossTabDocument = (value: unknown): CrossTabDocument | undefined =>
  isCrossTabDocument(value) ? value : undefined;

const openChannel = (): CrossTabChannel | undefined => {
  if (typeof BroadcastChannel === "undefined") {
    return undefined;
  }
  try {
    return new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
  } catch {
    return undefined;
  }
};

const resolveDocument = (): CrossTabDocument | undefined => {
  if (typeof document === "undefined") {
    return undefined;
  }
  return asCrossTabDocument(document);
};

const isCrossTabMessage = (data: unknown): data is CrossTabMessage =>
  typeof data === "object" &&
  data !== null &&
  (data as { type?: unknown }).type === CROSS_TAB_MESSAGE_TYPE;

export const startCrossTabSync = (
  userPersistence: StorePersistence,
  options: CrossTabSyncOptions = {}
): CrossTabSync => {
  const { store, persister } = userPersistence;
  const channel = options.channel ?? openChannel();
  const ownsChannel = options.channel === undefined;
  const post = channel?.postMessage.bind(channel);
  const doc = options.document ?? resolveDocument();
  const now = options.now ?? Date.now;
  const stats: CrossTabSyncStats = { loads: 0, broadcasts: 0 };

  let stopped = false;
  let applying = 0;
  let dirty = false;
  let broadcastScheduled = false;

  const flush = async (): Promise<void> => {
    broadcastScheduled = false;
    if (stopped || applying > 0 || !dirty) {
      return;
    }
    dirty = false;
    await persister.save().catch(ignore);
    if (stopped) {
      return;
    }
    stats.broadcasts += 1;
    post?.({ type: CROSS_TAB_MESSAGE_TYPE, at: now() });
  };

  const schedule = (): void => {
    if (stopped || broadcastScheduled || applying > 0 || !dirty) {
      return;
    }
    broadcastScheduled = true;
    queueMicrotask(() => {
      void flush();
    });
  };

  const refresh = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    applying += 1;
    stats.loads += 1;
    try {
      await persister.load().catch(ignore);
    } finally {
      applying -= 1;
    }
    schedule();
  };

  const onTransaction = (): void => {
    if (stopped || applying > 0) {
      return;
    }
    if (!hasChanges(store.getTransactionChanges())) {
      return;
    }
    dirty = true;
    schedule();
  };

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (isCrossTabMessage(event.data)) {
      void refresh();
    }
  };

  const onVisibilityChange = (): void => {
    if (doc?.visibilityState === "visible") {
      void refresh();
    }
  };

  const onPageShow = (): void => {
    void refresh();
  };

  const listenerId = store.addDidFinishTransactionListener(onTransaction);
  channel?.addEventListener("message", onMessage);
  doc?.addEventListener("visibilitychange", onVisibilityChange);
  doc?.addEventListener("pageshow", onPageShow);

  const stop = (): void => {
    if (stopped) {
      return;
    }
    stopped = true;
    store.delListener(listenerId);
    channel?.removeEventListener("message", onMessage);
    doc?.removeEventListener("visibilitychange", onVisibilityChange);
    doc?.removeEventListener("pageshow", onPageShow);
    if (ownsChannel) {
      channel?.close?.();
    }
  };

  return { stop, stats };
};
