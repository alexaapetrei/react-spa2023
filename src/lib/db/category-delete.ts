import type { Row, Store } from "tinybase";

import { isBuiltInCategory } from "./categories.ts";
import { contentFromRow } from "./custom-question-codec.ts";
import { sweepMedia } from "./media.ts";
import { categoryOf } from "./progress.ts";
import type { MediaId } from "./types.ts";

export interface CategoryDeleteCounts {
  readonly questions: number;
  readonly answered: number;
  readonly attempts: number;
}

const canonicalId = (id: string): string => id.trim().toLowerCase();

const isVerdict = (value: unknown): boolean =>
  value === "correct" || value === "wrong";

const questionIdOf = (rowId: string, row: Row): string =>
  typeof row.questionId === "string" && row.questionId.length > 0
    ? row.questionId
    : rowId;

const categoryOfRow = (rowId: string, row: Row): string => {
  if (typeof row.categoria === "string" && row.categoria.trim().length > 0) {
    return canonicalId(row.categoria);
  }
  return categoryOf(questionIdOf(rowId, row));
};

const questionIdsOf = (
  store: Store,
  categoryId: string
): ReadonlySet<string> => {
  const ids = new Set<string>();
  for (const [rowId, row] of Object.entries(
    store.getTable("customQuestions")
  )) {
    if (categoryOfRow(rowId, row) === categoryId) {
      ids.add(rowId);
    }
  }
  return ids;
};

const progressBelongs = (
  rowId: string,
  row: Row,
  categoryId: string,
  questionIds: ReadonlySet<string>
): boolean =>
  questionIds.has(questionIdOf(rowId, row)) ||
  categoryOfRow(rowId, row) === categoryId;

const progressRowIdsOf = (
  store: Store,
  categoryId: string,
  questionIds: ReadonlySet<string>
): string[] => {
  const ids: string[] = [];
  for (const [rowId, row] of Object.entries(store.getTable("progress"))) {
    if (progressBelongs(rowId, row, categoryId, questionIds)) {
      ids.push(rowId);
    }
  }
  return ids;
};

const contentRowIdsOf = (
  store: Store,
  questionIds: ReadonlySet<string>
): string[] => {
  const ids: string[] = [];
  for (const [rowId, row] of Object.entries(store.getTable("customContent"))) {
    const decoded = contentFromRow(rowId, row);
    if (decoded !== undefined && questionIds.has(decoded.questionId)) {
      ids.push(rowId);
    }
  }
  return ids;
};

export const categoryDeleteCounts = (
  id: string,
  store: Store
): CategoryDeleteCounts => {
  const categoryId = canonicalId(id);
  const questionIds = questionIdsOf(store, categoryId);
  let answered = 0;
  let attempts = 0;
  for (const [rowId, row] of Object.entries(store.getTable("progress"))) {
    if (!progressBelongs(rowId, row, categoryId, questionIds)) {
      continue;
    }
    if (isVerdict(row.verdict)) {
      answered += 1;
    }
    if (typeof row.attempts === "number" && Number.isFinite(row.attempts)) {
      attempts += row.attempts;
    }
  }
  return { questions: questionIds.size, answered, attempts };
};

const referencedImageIds = (store: Store): Set<MediaId> => {
  const ids = new Set<MediaId>();
  for (const [rowId, row] of Object.entries(store.getTable("customContent"))) {
    const decoded = contentFromRow(rowId, row);
    if (decoded === undefined) {
      continue;
    }
    if (decoded.content.q.imageId !== undefined) {
      ids.add(decoded.content.q.imageId);
    }
    for (const answer of Object.values(decoded.content.ans)) {
      if (answer.imageId !== undefined) {
        ids.add(answer.imageId);
      }
    }
  }
  return ids;
};

/**
 * Delete a custom category and everything that belongs to it, then sweep
 * media that no remaining content row references.
 */
export const deleteCategory = async (
  id: string,
  store: Store
): Promise<CategoryDeleteCounts> => {
  const categoryId = canonicalId(id);
  if (isBuiltInCategory(categoryId)) {
    throw new Error(`Cannot delete the built-in category "${categoryId}".`);
  }
  if (!store.hasRow("categories", categoryId)) {
    throw new Error(`No custom category with the id "${categoryId}".`);
  }
  const counts = categoryDeleteCounts(categoryId, store);
  const questionIds = questionIdsOf(store, categoryId);
  const progressRowIds = progressRowIdsOf(store, categoryId, questionIds);
  const contentRowIds = contentRowIdsOf(store, questionIds);

  store.transaction(() => {
    for (const rowId of progressRowIds) {
      store.delRow("progress", rowId);
    }
    for (const rowId of contentRowIds) {
      store.delRow("customContent", rowId);
    }
    for (const questionId of questionIds) {
      store.delRow("customQuestions", questionId);
    }
    store.delRow("categories", categoryId);
  });

  await sweepMedia(referencedImageIds(store), store);

  return counts;
};
