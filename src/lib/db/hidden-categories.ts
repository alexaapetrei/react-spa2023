import type { Store } from "tinybase";

import {
  categoriesSnapshot,
  hiddenCategoryIds,
  isBuiltInCategory,
} from "./categories.ts";
import type { StoredCategory } from "./categories.ts";

export interface HideCategoryOptions {
  readonly now?: number | undefined;
}

/**
 * Hide a built-in category on this device. The category's questions,
 * content, progress and media are not touched. Returns false for unknown
 * or custom ids, which cannot be hidden this way.
 */
export const hideCategory = (
  id: string,
  store: Store,
  options: HideCategoryOptions = {}
): boolean => {
  const key = id.trim().toLowerCase();
  if (!isBuiltInCategory(key)) {
    return false;
  }
  store.setRow("hiddenCategories", key, {
    hiddenAt: options.now ?? Date.now(),
  });
  return true;
};

/**
 * Bring a hidden built-in back to the sets. Returns false when the id is
 * not a built-in or was not hidden.
 */
export const restoreCategory = (id: string, store: Store): boolean => {
  const key = id.trim().toLowerCase();
  if (!isBuiltInCategory(key) || !store.hasRow("hiddenCategories", key)) {
    return false;
  }
  store.delRow("hiddenCategories", key);
  return true;
};

/** Hidden built-ins in dataset order, with their bundled labels. */
export const hiddenCategoriesSnapshot = (
  store: Store
): readonly StoredCategory[] => {
  const hidden = hiddenCategoryIds(store);
  return categoriesSnapshot(store, { includeHidden: true }).filter(
    (category) => category.builtIn && hidden.has(category.id)
  );
};
