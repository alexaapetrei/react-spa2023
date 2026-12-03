import type { Row, Store } from "tinybase";

import { BUILTIN_CATEGORY_LABELS, CATEGORY_IDS } from "../categories.ts";
import type { CategoryLabels } from "../categories.ts";
import { LANGUAGES } from "./types.ts";
import type { Language } from "./types.ts";

export interface StoredCategory {
  readonly id: string;
  readonly labels: CategoryLabels;
  readonly builtIn: boolean;
}

export interface CategoryReadOptions {
  readonly includeHidden?: boolean;
}

const LABEL_CELLS: Record<Language, string> = {
  ro: "labelRo",
  en: "labelEn",
  de: "labelDe",
  hu: "labelHu",
};

const LABEL_FALLBACK: readonly Language[] = ["ro", "en", "de", "hu"];

const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const labelsFromRow = (row: Row): CategoryLabels => {
  const labels: CategoryLabels = {};
  for (const language of LANGUAGES) {
    const value = text(row[LABEL_CELLS[language]]);
    if (value.length > 0) {
      labels[language] = value;
    }
  }
  return labels;
};

const hasLabel = (labels: CategoryLabels): boolean =>
  LANGUAGES.some((language) => (labels[language] ?? "").length > 0);

export const hiddenCategoryIds = (store: Store): ReadonlySet<string> =>
  new Set(Object.keys(store.getTable("hiddenCategories")));

const customCategories = (store: Store): readonly StoredCategory[] =>
  Object.entries(store.getTable("categories"))
    .flatMap(([id, row]) => {
      const labels = labelsFromRow(row);
      if (!hasLabel(labels)) {
        return [];
      }
      const createdAt =
        typeof row.createdAt === "number" ? row.createdAt : 0;
      return [{ createdAt, id, labels }];
    })
    .toSorted((left, right) =>
      left.createdAt === right.createdAt
        ? left.id.localeCompare(right.id)
        : left.createdAt - right.createdAt
    )
    .map(({ id, labels }) => ({ id, labels, builtIn: false }));

const builtInCategories = (
  store: Store,
  includeHidden: boolean
): readonly StoredCategory[] => {
  const hidden = includeHidden ? new Set<string>() : hiddenCategoryIds(store);
  return CATEGORY_IDS.filter((id) => !hidden.has(id)).map((id) => ({
    id,
    labels: BUILTIN_CATEGORY_LABELS[id] ?? {},
    builtIn: true,
  }));
};

export const categoriesSnapshot = (
  store: Store,
  options: CategoryReadOptions = {}
): readonly StoredCategory[] => [
  ...builtInCategories(store, options.includeHidden === true),
  ...customCategories(store),
];

export const categoryById = (
  store: Store,
  id: string,
  options: CategoryReadOptions = {}
): StoredCategory | undefined => {
  const key = id.trim().toLowerCase();
  return categoriesSnapshot(store, options).find(
    (category) => category.id === key
  );
};

export const isBuiltInCategory = (id: string): boolean =>
  CATEGORY_IDS.includes(id.trim().toLowerCase());

export const isHiddenCategory = (store: Store, id: string): boolean =>
  hiddenCategoryIds(store).has(id.trim().toLowerCase());

/** First non-empty label in the UI language, then ro → en → de → hu. */
export const labelFor = (
  category: StoredCategory,
  language: Language
): string => {
  const order = [
    language,
    ...LABEL_FALLBACK.filter((candidate) => candidate !== language),
  ];
  for (const candidate of order) {
    const value = text(category.labels[candidate]);
    if (value.length > 0) {
      return value;
    }
  }
  return category.id;
};

/** Resolve a label from a snapshot; unknown ids fall back to the id. */
export const labelOf = (
  categories: readonly StoredCategory[],
  id: string,
  language: Language
): string => {
  const key = id.trim().toLowerCase();
  const category = categories.find((candidate) => candidate.id === key);
  return category === undefined ? key : labelFor(category, language);
};
