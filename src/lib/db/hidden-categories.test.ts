import { describe, expect, it } from "vite-plus/test";

import { CATEGORY_IDS } from "../categories.ts";
import {
  hiddenCategoriesSnapshot,
  hideCategory,
  restoreCategory,
} from "./hidden-categories.ts";
import { createUserStore } from "./store.ts";

const otherTables = (store: ReturnType<typeof createUserStore>) => {
  const tables = structuredClone(store.getTables());
  delete tables.hiddenCategories;
  return tables;
};

describe(hideCategory, () => {
  it("writes a hidden row for a built-in and returns true", () => {
    const store = createUserStore();

    expect(hideCategory("A", store, { now: 1234 })).toBeTruthy();

    expect({ ...store.getRow("hiddenCategories", "a") }).toStrictEqual({
      hiddenAt: 1234,
    });
  });

  it("refuses unknown and custom ids", () => {
    const store = createUserStore();
    store.setRow("categories", "custom", {
      labelRo: "Custom",
      createdAt: 1,
    });

    expect(hideCategory("missing", store)).toBeFalsy();
    expect(hideCategory("custom", store)).toBeFalsy();
    expect({ ...store.getTable("hiddenCategories") }).toStrictEqual({});
  });

  it("leaves questions, content, progress and media untouched", () => {
    const store = createUserStore();
    store.setRow("customQuestions", "a-custom-1", {
      categoria: "a",
      correct: "a",
      createdAt: 1,
      updatedAt: 1,
      primaryLang: "ro",
    });
    store.setRow("customContent", "a-custom-1-ro", {
      questionId: "a-custom-1",
      lang: "ro",
      text: "Question",
      answers: { a: "Right", b: "Wrong" },
      search: "question",
      imageId: null,
    });
    store.setRow("progress", "a-1", {
      questionId: "a-1",
      categoria: "a",
      verdict: "correct",
      answeredAt: 1,
      attempts: 1,
    });
    store.setRow("media", "image-1", {
      mime: "image/png",
      bytes: 10,
      width: 1,
      height: 1,
      createdAt: 1,
    });
    const before = otherTables(store);

    hideCategory("a", store);
    expect(otherTables(store)).toStrictEqual(before);

    restoreCategory("a", store);
    expect(otherTables(store)).toStrictEqual(before);
  });
});

describe(restoreCategory, () => {
  it("removes the hidden row and returns true", () => {
    const store = createUserStore();
    hideCategory("a", store);

    expect(restoreCategory("A", store)).toBeTruthy();

    expect(store.hasRow("hiddenCategories", "a")).toBeFalsy();
  });

  it("returns false when the built-in is not hidden", () => {
    const store = createUserStore();

    expect(restoreCategory("a", store)).toBeFalsy();
    expect(restoreCategory("custom", store)).toBeFalsy();
    expect(restoreCategory("missing", store)).toBeFalsy();
  });
});

describe(hiddenCategoriesSnapshot, () => {
  it("lists hidden built-ins in dataset order with bundled labels", () => {
    const store = createUserStore();
    hideCategory("b", store);
    hideCategory("a", store);

    const hidden = hiddenCategoriesSnapshot(store);

    expect(hidden.map(({ id }) => id)).toStrictEqual([
      CATEGORY_IDS[0],
      CATEGORY_IDS[1],
    ]);
    expect(hidden.every(({ builtIn }) => builtIn)).toBeTruthy();
    expect(hidden[0]?.labels.ro?.length).toBeGreaterThan(0);
  });

  it("is empty when nothing is hidden", () => {
    const store = createUserStore();

    expect(hiddenCategoriesSnapshot(store)).toStrictEqual([]);
  });
});
