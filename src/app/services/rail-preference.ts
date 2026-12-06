import { Context, Effect, Layer, Queue, Stream } from "effect";
import type { Cause } from "effect";

export const RAIL_STORAGE_KEY = "sidebar-panel-pinned";

export const DEFAULT_PINNED = false;

const storage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

const readItem = (key: string): string | null => {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

const writeItem = (key: string, value: string): boolean => {
  try {
    storage()?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

const isStoredPinned = (value: string | null): value is "true" | "false" =>
  value === "true" || value === "false";

const readPinned = (): boolean => {
  const stored = readItem(RAIL_STORAGE_KEY);
  if (!isStoredPinned(stored)) {
    return DEFAULT_PINNED;
  }
  return stored === "true";
};

export interface RailPreferenceShape {
  readonly pinned: Stream.Stream<boolean>;
  readonly current: () => boolean;
  readonly change: (pinned: boolean) => Effect.Effect<void>;
}

export const createRailPreference = (): RailPreferenceShape => {
  let pinned = readPinned();

  const queues = new Set<Queue.Queue<boolean, Cause.Done>>();

  const pinnedStream = Stream.callback<boolean>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        queues.add(queue);
        Queue.offerUnsafe(queue, pinned);
      }),
      () =>
        Effect.sync(() => {
          queues.delete(queue);
        })
    )
  );

  const apply = (next: boolean): void => {
    if (next === pinned) {
      return;
    }
    pinned = next;
    for (const queue of queues) {
      Queue.offerUnsafe(queue, pinned);
    }
  };

  return {
    pinned: pinnedStream,
    current: () => pinned,
    change: (next) =>
      Effect.sync(() => {
        writeItem(RAIL_STORAGE_KEY, String(next));
        apply(next);
      }),
  };
};

let sharedRail: RailPreferenceShape | undefined;

const appRail = (): RailPreferenceShape => {
  sharedRail ??= createRailPreference();
  return sharedRail;
};

export const currentRailPinned = (): boolean => appRail().current();

export class RailPreference extends Context.Service<
  RailPreference,
  RailPreferenceShape
>()("RailPreference") {
  static readonly layer = Layer.sync(RailPreference, appRail);

  static layerFor(instance: RailPreferenceShape): Layer.Layer<RailPreference> {
    return Layer.succeed(RailPreference, instance);
  }
}
