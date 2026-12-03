import { describe, expect, it } from "vite-plus/test";

import { isUlid } from "./ulid.ts";
import {
  addCategory,
  CATEGORY_LABEL_MAX_LENGTH,
  normalizeCategoryLabels,
  renameCategory,
} from "./category-write.ts";
import { createUserStore } from "./store.ts";

describe(normalizeCategoryLabels, () => {
  it("trims, drops empty slots, and caps at 40 characters", () => {
    expect(
      normalizeCategoryLabels({
        ro: "  Semne rutiere  ",
        en: "   ",
        de: "x".repeat(80),
      })
    ).toStrictEqual({
      ro: "Semne rutiere",
      de: "x".repeat(CATEGORY_LABEL_MAX_LENGTH),
    });
  });
});

describe(addCategory, () => {
  it("creates a lowercase ULID row with trimmed labels", () => {
    const store = createUserStore();
    const category = addCategory(
      { ro: "  Legislație nouă ", en: "New legislation" },
      store,
      { now: 100 }
    );

    expect(isUlid(category.id)).toBeTruthy();
    expect(category.builtIn).toBeFalsy();
    expect({ ...store.getRow("categories", category.id) }).toStrictEqual({
      labelRo: "Legislație nouă",
      labelEn: "New legislation",
      createdAt: 100,
      updatedAt: 100,
    });
  });

  it("accepts a caller-supplied id and rejects duplicates", () => {
    const store = createUserStore();
    const id = "01j8z6m8c9x4q2v7w3t5y6b1n0";
    addCategory({ ro: "Una" }, store, { id });
    expect(() => addCategory({ ro: "Alta" }, store, { id })).toThrow(
      "already exists"
    );
  });

  it("allows duplicate display names", () => {
    const store = createUserStore();
    addCategory({ ro: "Semne" }, store);
    addCategory({ ro: "Semne" }, store);
    expect(
      Object.values(store.getTable("categories")).filter(
        (row) => row.labelRo === "Semne"
      )
    ).toHaveLength(2);
  });

  it("rejects a category with no label", () => {
    const store = createUserStore();
    expect(() => addCategory({ ro: "  ", en: "" }, store)).toThrow(
      "at least one label"
    );
  });
});

describe(renameCategory, () => {
  it("changes labels only, keeping id and createdAt", () => {
    const store = createUserStore();
    const category = addCategory({ ro: "Vechi" }, store, { now: 1 });
    const renamed = renameCategory(
      category.id,
      { ro: "Nou", hu: "Új" },
      store,
      { now: 2 }
    );

    expect(renamed?.id).toBe(category.id);
    expect({ ...store.getRow("categories", category.id) }).toStrictEqual({
      labelRo: "Nou",
      labelHu: "Új",
      createdAt: 1,
      updatedAt: 2,
    });
  });

  it("refuses built-ins and unknown ids", () => {
    const store = createUserStore();
    expect(renameCategory("a", { ro: "Altceva" }, store)).toBeUndefined();
    expect(
      renameCategory("01j8z6m8c9x4q2v7w3t5y6b1n0", { ro: "X" }, store)
    ).toBeUndefined();
  });

  it("refuses to empty every label", () => {
    const store = createUserStore();
    const category = addCategory({ ro: "Vechi" }, store);
    expect(() => renameCategory(category.id, { ro: " " }, store)).toThrow(
      "at least one label"
    );
  });
});
