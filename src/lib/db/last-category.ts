import type { Store } from "tinybase";

export const LAST_CATEGORY_VALUE = "lastCategoria";

const normalize = (id: unknown): string | undefined =>
  typeof id === "string" && id.trim().length > 0
    ? id.trim().toLowerCase()
    : undefined;

export const rememberCategory = (id: unknown, store: Store): void => {
  const categoria = normalize(id);
  if (categoria === undefined) {
    return;
  }
  store.setValue(LAST_CATEGORY_VALUE, categoria);
};

export const lastCategory = (store: Store): string => {
  const value = store.getValue(LAST_CATEGORY_VALUE);
  return typeof value === "string" ? value : "";
};
