import type { StoredCategory } from "@/lib/db/categories";

export const normalizeCategoryId = (
  id: string | undefined
): string | undefined => {
  const normalized = id?.trim().toLowerCase();
  return normalized === undefined || normalized.length === 0
    ? undefined
    : normalized;
};

export const selectedCategoryOf = (
  categories: readonly StoredCategory[],
  requested: string | undefined
): StoredCategory | undefined => {
  const normalized = normalizeCategoryId(requested);
  if (normalized !== undefined) {
    const match = categories.find((category) => category.id === normalized);
    if (match !== undefined) {
      return match;
    }
  }
  return categories[0];
};
