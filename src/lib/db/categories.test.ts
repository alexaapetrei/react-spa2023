import { describe, expect, it } from "vite-plus/test";

import { BUILTIN_CATEGORY_LABELS, CATEGORY_IDS } from "../categories.ts";
import {
  categoriesSnapshot,
  categoryById,
  hiddenCategoryIds,
  isBuiltInCategory,
  isHiddenCategory,
  labelFor,
} from "./categories.ts";
import { createUserStore } from "./store.ts";
import { LANGUAGES } from "./types.ts";

const customRow = {
  labelRo: "Legislație nouă",
  labelEn: "New legislation",
  createdAt: 10,
  updatedAt: 10,
};

describe("built-in category labels", () => {
  it("covers every dataset category in all four languages", () => {
    expect(Object.keys(BUILTIN_CATEGORY_LABELS).toSorted()).toStrictEqual(
      [...CATEGORY_IDS].toSorted()
    );
    for (const id of CATEGORY_IDS) {
      const labels = BUILTIN_CATEGORY_LABELS[id] ?? {};
      for (const language of LANGUAGES) {
        expect((labels[language] ?? "").trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe(categoriesSnapshot, () => {
  it("lists built-ins in dataset order, then customs by creation", () => {
    const store = createUserStore();
    store.setRow("categories", "b-custom", customRow);
    store.setRow("categories", "a-custom", {
      labelRo: "Semne rutiere",
      createdAt: 5,
    });

    const categories = categoriesSnapshot(store);
    expect(
      categories.slice(0, CATEGORY_IDS.length).map(({ id }) => id)
    ).toStrictEqual([...CATEGORY_IDS]);
    expect(categories.slice(-2).map(({ id }) => id)).toStrictEqual([
      "a-custom",
      "b-custom",
    ]);
    expect(categories.at(-1)?.labels.ro).toBe("Legislație nouă");
    expect(categories.every(({ builtIn }) => builtIn)).toBeFalsy();
  });

  it("skips custom rows without a label", () => {
    const store = createUserStore();
    store.setRow("categories", "empty", { createdAt: 1 });
    expect(
      categoriesSnapshot(store).some(({ id }) => id === "empty")
    ).toBeFalsy();
  });

  it("excludes hidden built-ins unless asked", () => {
    const store = createUserStore();
    store.setRow("hiddenCategories", "a", { hiddenAt: 1 });

    expect(hiddenCategoryIds(store).has("a")).toBeTruthy();
    expect(isHiddenCategory(store, "A")).toBeTruthy();
    expect(categoriesSnapshot(store).some(({ id }) => id === "a")).toBeFalsy();
    expect(
      categoriesSnapshot(store, { includeHidden: true }).some(
        ({ id }) => id === "a"
      )
    ).toBeTruthy();
  });

  it("looks up by canonical lowercase id and recognises built-ins", () => {
    const store = createUserStore();
    store.setRow("categories", "01j8z6m8c9x4q2v7w3t5y6b1n0", customRow);

    expect(categoryById(store, "01J8Z6M8C9X4Q2V7W3T5Y6B1N0")?.labels.ro).toBe(
      "Legislație nouă"
    );
    expect(categoryById(store, "missing")).toBeUndefined();
    expect(isBuiltInCategory("B")).toBeTruthy();
    expect(isBuiltInCategory("custom")).toBeFalsy();
  });
});

describe(labelFor, () => {
  const category = {
    id: "01j8z6m8c9x4q2v7w3t5y6b1n0",
    labels: { en: "Road signs" },
    builtIn: false,
  } as const;

  it("falls back to ro → en → de → hu", () => {
    expect(labelFor(category, "ro")).toBe("Road signs");
    expect(labelFor(category, "de")).toBe("Road signs");
    expect(labelFor(category, "hu")).toBe("Road signs");
    expect(labelFor(category, "en")).toBe("Road signs");
  });

  it("prefers the requested language", () => {
    expect(
      labelFor({ ...category, labels: { ro: "Semne", en: "Signs" } }, "ro")
    ).toBe("Semne");
  });

  it("falls back to the id when every slot is empty", () => {
    expect(labelFor({ ...category, labels: {} }, "ro")).toBe(category.id);
  });
});
