import type { Row, Store } from "tinybase";

import type { CategoryLabels } from "../categories.ts";
import { categoriesSnapshot, isBuiltInCategory } from "./categories.ts";
import type { StoredCategory } from "./categories.ts";
import { LANGUAGES } from "./types.ts";
import type { Language } from "./types.ts";
import { ulid } from "./ulid.ts";

export const CATEGORY_LABEL_MAX_LENGTH = 40;

const LABEL_CELLS: Record<Language, string> = {
  ro: "labelRo",
  en: "labelEn",
  de: "labelDe",
  hu: "labelHu",
};

const cap = (value: string): string =>
  value.trim().slice(0, CATEGORY_LABEL_MAX_LENGTH);

/** Trim, cap at 40, and drop empty slots. */
export const normalizeCategoryLabels = (
  labels: CategoryLabels
): CategoryLabels => {
  const normalized: CategoryLabels = {};
  for (const language of LANGUAGES) {
    const value = cap(labels[language] ?? "");
    if (value.length > 0) {
      normalized[language] = value;
    }
  }
  return normalized;
};

const labelRow = (labels: CategoryLabels): Row => {
  const row: Row = {};
  for (const language of LANGUAGES) {
    const value = labels[language];
    if (value !== undefined) {
      row[LABEL_CELLS[language]] = value;
    }
  }
  return row;
};

const assertLabels = (labels: CategoryLabels): void => {
  if (!LANGUAGES.some((language) => (labels[language] ?? "").length > 0)) {
    throw new Error("A category needs at least one label.");
  }
};

const unusedId = (store: Store, preferred?: string): string => {
  const requested = preferred?.trim().toLowerCase();
  if (requested !== undefined && requested.length > 0) {
    if (isBuiltInCategory(requested) || store.hasRow("categories", requested)) {
      throw new Error(`A category with the id "${requested}" already exists.`);
    }
    return requested;
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = ulid();
    if (
      !isBuiltInCategory(candidate) &&
      !store.hasRow("categories", candidate)
    ) {
      return candidate;
    }
  }
  throw new Error("Could not allocate a category id.");
};

export interface AddCategoryOptions {
  readonly id?: string | undefined;
  readonly now?: number | undefined;
}

export const addCategory = (
  labels: CategoryLabels,
  store: Store,
  options: AddCategoryOptions = {}
): StoredCategory => {
  const normalized = normalizeCategoryLabels(labels);
  assertLabels(normalized);
  const now = options.now ?? Date.now();
  const id = unusedId(store, options.id);
  store.setRow("categories", id, {
    ...labelRow(normalized),
    createdAt: now,
    updatedAt: now,
  });
  return { id, labels: normalized, builtIn: false };
};

export interface RenameCategoryOptions {
  readonly now?: number | undefined;
}

export const renameCategory = (
  id: string,
  labels: CategoryLabels,
  store: Store,
  options: RenameCategoryOptions = {}
): StoredCategory | undefined => {
  const key = id.trim().toLowerCase();
  if (isBuiltInCategory(key) || !store.hasRow("categories", key)) {
    return undefined;
  }
  const normalized = normalizeCategoryLabels(labels);
  assertLabels(normalized);
  const now = options.now ?? Date.now();
  const existing = store.getRow("categories", key);
  store.setRow("categories", key, {
    ...labelRow(normalized),
    createdAt:
      typeof existing.createdAt === "number" ? existing.createdAt : now,
    updatedAt: now,
  });
  return { id: key, labels: normalized, builtIn: false };
};

export const categoryWithLabels = (
  store: Store,
  id: string
): StoredCategory | undefined =>
  categoriesSnapshot(store).find((category) => category.id === id);
