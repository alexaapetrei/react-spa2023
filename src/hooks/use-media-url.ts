import { useEffect, useSyncExternalStore } from "react";

import { mediaStore } from "../lib/db/media.ts";
import type { MediaId } from "../lib/db/types.ts";

const MAX_URLS = 20;

interface UrlEntry {
  url: string;
  refs: number;
}

const entries = new Map<MediaId, UrlEntry>();
const loads = new Map<MediaId, Promise<string | undefined>>();
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

const subscribeToEntries = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const evict = (): void => {
  while (entries.size > MAX_URLS) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) {
      return;
    }
    const entry = entries.get(oldest);
    entries.delete(oldest);
    if (entry !== undefined) {
      URL.revokeObjectURL(entry.url);
    }
  }
};

const touch = (id: MediaId): UrlEntry | undefined => {
  const entry = entries.get(id);
  if (entry === undefined) {
    return undefined;
  }
  entries.delete(id);
  entries.set(id, entry);
  return entry;
};

const loadUrl = (id: MediaId): Promise<string | undefined> => {
  const pending = loads.get(id);
  if (pending !== undefined) {
    return pending;
  }
  const task = (async (): Promise<string | undefined> => {
    try {
      const blob = await mediaStore.get(id);
      if (blob === undefined) {
        return undefined;
      }
      const url = URL.createObjectURL(blob);
      const existing = entries.get(id);
      if (existing === undefined) {
        entries.set(id, { url, refs: 0 });
        evict();
        return url;
      }
      if (existing.url !== url) {
        URL.revokeObjectURL(url);
        return existing.url;
      }
      return url;
    } catch {
      return undefined;
    } finally {
      loads.delete(id);
    }
  })();
  loads.set(id, task);
  return task;
};

const retain = (id: MediaId, url: string): boolean => {
  const entry = entries.get(id);
  if (entry === undefined || entry.url !== url) {
    return false;
  }
  entry.refs += 1;
  return true;
};

const release = (id: MediaId): void => {
  const entry = entries.get(id);
  if (entry === undefined) {
    return;
  }
  entry.refs -= 1;
  if (entry.refs > 0) {
    return;
  }
  entries.delete(id);
  URL.revokeObjectURL(entry.url);
};

const readUrl = (id: MediaId | null | undefined): string | undefined =>
  id === null || id === undefined ? undefined : entries.get(id)?.url;

const readServerUrl = (): string | undefined => undefined;

export const useMediaUrl = (
  id: MediaId | null | undefined
): string | undefined => {
  const url = useSyncExternalStore(
    subscribeToEntries,
    () => readUrl(id),
    readServerUrl
  );

  useEffect(() => {
    if (id === null || id === undefined) {
      return;
    }

    let active = true;
    let retained = false;

    const cached = touch(id);
    if (cached === undefined) {
      void (async () => {
        const loaded = await loadUrl(id);
        if (active && loaded !== undefined) {
          retained = retain(id, loaded);
        }
        notify();
      })();
    } else {
      retained = retain(id, cached.url);
    }

    return () => {
      active = false;
      if (retained) {
        retained = false;
        release(id);
      }
    };
  }, [id]);

  return url;
};
