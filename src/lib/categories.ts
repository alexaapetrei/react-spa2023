import catego from "@/data/catego.json";
import categoryLabels from "@/data/category-labels.json";

import type { Language } from "./db/types";

/**
 * Category keys in dataset order (`a`, `b`, `c`, `d`, `e`, `r`, `t`, `dan`).
 *
 * Derived from the source data rather than hard-coded, so adding a category to
 * the JSON is enough — no list to keep in sync. The dataset is imported by the
 * router already, so this shares the same module instance.
 */
export const CATEGORY_IDS: readonly string[] = Object.keys(catego);

export type CategoryLabels = Partial<Record<Language, string>>;

/** Built-in display names, bundled with the app. Never stored per device. */
export const BUILTIN_CATEGORY_LABELS = categoryLabels as Readonly<
  Record<string, CategoryLabels>
>;

/** Display label for a category key — the key itself, uppercased. */
export const categoryLabel = (categoria: string): string =>
  categoria.toUpperCase();
