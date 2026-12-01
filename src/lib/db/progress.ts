import { useSyncExternalStore } from "react";
import type { Row, Store } from "tinybase";

import { userStore } from "./store.ts";
import type { Verdict } from "./types.ts";

export interface QuizProgress {
  corecte: string[];
  gresite: string[];
}

export interface CategoryStats {
  correct: number;
  wrong: number;
  answered: number;
  total: number | null;
  accuracy: number;
  coverage: number | null;
}

const EMPTY: QuizProgress = Object.freeze({ corecte: [], gresite: [] });

export const categoryOf = (id: string): string => {
  const dash = id.indexOf("-");
  return dash === -1 ? id : id.slice(0, dash);
};

const isVerdict = (value: unknown): value is Verdict =>
  value === "correct" || value === "wrong";

const questionIdOf = (rowId: string, row: Row): string => {
  const { questionId } = row;
  return typeof questionId === "string" && questionId.length > 0
    ? questionId
    : rowId;
};

const deriveProgress = (store: Store): QuizProgress => {
  const corecte: string[] = [];
  const gresite: string[] = [];

  for (const [rowId, row] of Object.entries(store.getTable("progress"))) {
    if (!isVerdict(row.verdict)) {
      continue;
    }
    const id = questionIdOf(rowId, row);
    if (row.verdict === "correct") {
      corecte.push(id);
    } else {
      gresite.push(id);
    }
  }

  if (corecte.length === 0 && gresite.length === 0) {
    return EMPTY;
  }

  corecte.sort();
  gresite.sort();
  return { corecte, gresite };
};

interface ProgressCache {
  progress: QuizProgress | undefined;
  listeners: Set<() => void>;
}

const caches = new WeakMap<Store, ProgressCache>();

const cacheFor = (store: Store): ProgressCache => {
  const existing = caches.get(store);
  if (existing !== undefined) {
    return existing;
  }

  const cache: ProgressCache = { progress: undefined, listeners: new Set() };
  caches.set(store, cache);
  store.addTableListener("progress", () => {
    cache.progress = undefined;
    for (const listener of cache.listeners) {
      listener();
    }
  });
  return cache;
};

export const progressSnapshot = (store: Store = userStore()): QuizProgress => {
  const cache = cacheFor(store);
  cache.progress ??= deriveProgress(store);
  return cache.progress;
};

const subscribeProgress = (
  store: Store,
  listener: () => void
): (() => void) => {
  const { listeners } = cacheFor(store);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

interface ProgressAccessors {
  subscribe: (listener: () => void) => () => void;
  snapshot: () => QuizProgress;
}

const accessors = new WeakMap<Store, ProgressAccessors>();

const accessorsFor = (store: Store): ProgressAccessors => {
  const existing = accessors.get(store);
  if (existing !== undefined) {
    return existing;
  }

  const next: ProgressAccessors = {
    subscribe: (listener) => subscribeProgress(store, listener),
    snapshot: () => progressSnapshot(store),
  };
  accessors.set(store, next);
  return next;
};

const emptySnapshot = (): QuizProgress => EMPTY;

export const useProgress = (store: Store = userStore()): QuizProgress => {
  const { subscribe, snapshot } = accessorsFor(store);
  return useSyncExternalStore(subscribe, snapshot, emptySnapshot);
};

export const recordAnswer = (
  id: string,
  correct: boolean,
  store: Store = userStore()
): void => {
  if (
    typeof id !== "string" ||
    id.trim().length === 0 ||
    typeof correct !== "boolean"
  ) {
    return;
  }

  const previous = store.getCell("progress", id, "attempts");
  const attempts =
    typeof previous === "number" && Number.isFinite(previous)
      ? previous + 1
      : 1;

  store.setRow("progress", id, {
    questionId: id,
    categoria: categoryOf(id),
    verdict: correct ? "correct" : "wrong",
    answeredAt: Date.now(),
    attempts,
  });
};

export const clearCategory = (
  categoria: string,
  store: Store = userStore()
): void => {
  const rowIds = Object.entries(store.getTable("progress"))
    .filter(
      ([rowId, row]) => categoryOf(questionIdOf(rowId, row)) === categoria
    )
    .map(([rowId]) => rowId);

  if (rowIds.length === 0) {
    return;
  }

  store.transaction(() => {
    for (const rowId of rowIds) {
      store.delRow("progress", rowId);
    }
  });
};

export const clearAllProgress = (store: Store = userStore()): void => {
  store.delTable("progress");
};

export const categoryStats = (
  progress: QuizProgress,
  categoria: string,
  total: number | null = null
): CategoryStats => {
  const correct = progress.corecte.filter(
    (id) => categoryOf(id) === categoria
  ).length;
  const wrong = progress.gresite.filter(
    (id) => categoryOf(id) === categoria
  ).length;
  const answered = correct + wrong;

  return {
    correct,
    wrong,
    answered,
    total,
    accuracy: answered > 0 ? Math.round((correct / answered) * 100) : 0,
    coverage:
      total !== null && total > 0
        ? Math.min(100, Math.round((answered / total) * 100))
        : null,
  };
};

export const useCategoryStats = (
  categoria: string,
  total: number | null = null,
  store: Store = userStore()
): CategoryStats => categoryStats(useProgress(store), categoria, total);
