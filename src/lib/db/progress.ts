import type { Row, Store } from "tinybase";

import type { Verdict } from "./types.ts";

export interface QuizProgress {
  readonly corecte: readonly string[];
  readonly gresite: readonly string[];
  /** Stored category cells that differ from the question-id prefix. */
  readonly categorii?: Readonly<Record<string, string>>;
}

export interface CategoryStats {
  correct: number;
  wrong: number;
  answered: number;
  total: number | null;
  accuracy: number;
  coverage: number | null;
}

export const EMPTY_PROGRESS: QuizProgress = Object.freeze({
  corecte: [],
  gresite: [],
});

export const categoryOf = (id: string): string => {
  const dash = id.indexOf("-");
  return dash === -1 ? id : id.slice(0, dash);
};

export const categoryOfProgress = (
  progress: QuizProgress,
  id: string
): string => progress.categorii?.[id] ?? categoryOf(id);

const isVerdict = (value: unknown): value is Verdict =>
  value === "correct" || value === "wrong";

const questionIdOf = (rowId: string, row: Row): string => {
  const { questionId } = row;
  return typeof questionId === "string" && questionId.length > 0
    ? questionId
    : rowId;
};

const storedCategory = (row: Row): string | undefined => {
  const { categoria } = row;
  if (typeof categoria !== "string") {
    return undefined;
  }
  const value = categoria.trim().toLowerCase();
  return value.length > 0 ? value : undefined;
};

const rowCategory = (rowId: string, row: Row): string =>
  storedCategory(row) ?? categoryOf(questionIdOf(rowId, row));

const deriveProgress = (store: Store): QuizProgress => {
  const corecte: string[] = [];
  const gresite: string[] = [];
  const categorii: Record<string, string> = {};

  for (const [rowId, row] of Object.entries(store.getTable("progress"))) {
    if (!isVerdict(row.verdict)) {
      continue;
    }
    const id = questionIdOf(rowId, row);
    const categoria = rowCategory(rowId, row);
    if (categoria !== categoryOf(id)) {
      categorii[id] = categoria;
    }
    if (row.verdict === "correct") {
      corecte.push(id);
    } else {
      gresite.push(id);
    }
  }

  if (corecte.length === 0 && gresite.length === 0) {
    return EMPTY_PROGRESS;
  }

  corecte.sort();
  gresite.sort();
  return Object.keys(categorii).length === 0
    ? { corecte, gresite }
    : { categorii, corecte, gresite };
};

export const progressSnapshot = (store: Store): QuizProgress =>
  deriveProgress(store);

export const recordAnswer = (
  id: unknown,
  correct: unknown,
  store: Store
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

export const clearCategory = (categoria: string, store: Store): void => {
  const key = categoria.trim().toLowerCase();
  const rowIds = Object.entries(store.getTable("progress"))
    .filter(([rowId, row]) => rowCategory(rowId, row) === key)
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

export const clearAllProgress = (store: Store): void => {
  store.delTable("progress");
};

export const categoryStats = (
  progress: QuizProgress,
  categoria: string,
  total: number | null = null
): CategoryStats => {
  const correct = progress.corecte.filter(
    (id) => categoryOfProgress(progress, id) === categoria
  ).length;
  const wrong = progress.gresite.filter(
    (id) => categoryOfProgress(progress, id) === categoria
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
