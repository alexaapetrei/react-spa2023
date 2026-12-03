import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createStorePersistence } from "./persist.ts";
import type { QuizProgress } from "./progress.ts";
import {
  categoryOf,
  categoryStats,
  clearAllProgress,
  clearCategory,
  progressSnapshot,
  recordAnswer,
} from "./progress.ts";
import { createUserStore } from "./store.ts";

const asType = <T>(value: string | number | boolean | undefined): T =>
  value as T;

describe("progress store", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe(categoryOf, () => {
    it("splits on the first delimiter and falls back to the whole id", () => {
      expect({
        namespaced: categoryOf("a-1066"),
        longName: categoryOf("dan-42"),
        nested: categoryOf("a-b-c"),
        unnamespaced: categoryOf("abc"),
        empty: categoryOf(""),
      }).toStrictEqual({
        namespaced: "a",
        longName: "dan",
        nested: "a",
        unnamespaced: "abc",
        empty: "",
      });
    });
  });

  describe(recordAnswer, () => {
    it("writes one complete row with a single timestamp", () => {
      vi.useFakeTimers();
      vi.setSystemTime(1_700_000_000_000);
      const store = createUserStore();

      recordAnswer("a-1", true, store);

      expect({ ...store.getRow("progress", "a-1") }).toStrictEqual({
        questionId: "a-1",
        categoria: "a",
        verdict: "correct",
        answeredAt: 1_700_000_000_000,
        attempts: 1,
      });
    });

    it("replaces the verdict and increments attempts on re-answer", () => {
      const store = createUserStore();

      recordAnswer("a-1", true, store);
      recordAnswer("a-1", false, store);
      recordAnswer("a-1", true, store);

      expect(progressSnapshot(store)).toStrictEqual({
        corecte: ["a-1"],
        gresite: [],
      });
      expect(store.getRowCount("progress")).toBe(1);
      expect(store.getCell("progress", "a-1", "verdict")).toBe("correct");
      expect(store.getCell("progress", "a-1", "attempts")).toBe(3);
    });

    it("keeps counts at one per distinct question however often it is answered", () => {
      const store = createUserStore();

      for (const id of ["a-1", "a-2", "dan-1"]) {
        recordAnswer(id, true, store);
      }
      for (const id of ["a-1", "a-2", "dan-1"]) {
        recordAnswer(id, false, store);
      }

      const progress = progressSnapshot(store);
      const stats = categoryStats(progress, "a");

      expect(progress).toStrictEqual({
        corecte: [],
        gresite: ["a-1", "a-2", "dan-1"],
      });
      expect(store.getRowCount("progress")).toBe(3);
      expect(stats).toStrictEqual({
        correct: 0,
        wrong: 2,
        answered: 2,
        total: null,
        accuracy: 0,
        coverage: null,
      });
    });

    it("ignores invalid ids and verdicts without writing a partial row", () => {
      const store = createUserStore();

      recordAnswer("", true, store);
      recordAnswer("   ", true, store);
      recordAnswer(asType<string>(42), true, store);
      recordAnswer("a-1", asType<boolean>("yes"), store);
      recordAnswer("a-1", asType<boolean>(undefined), store);

      expect(store.getRowCount("progress")).toBe(0);
      expect(progressSnapshot(store)).toStrictEqual({
        corecte: [],
        gresite: [],
      });

      recordAnswer("a-1", true, store);

      expect(store.getCell("progress", "a-1", "attempts")).toBe(1);
    });
  });

  describe(clearCategory, () => {
    it("removes exactly one category, not its longer siblings", () => {
      const store = createUserStore();

      recordAnswer("d-1", true, store);
      recordAnswer("dan-1", true, store);
      recordAnswer("dan-2", false, store);
      recordAnswer("a-1", true, store);

      clearCategory("d", store);

      expect(progressSnapshot(store)).toStrictEqual({
        corecte: ["a-1", "dan-1"],
        gresite: ["dan-2"],
      });
      expect(store.getRowIds("progress").toSorted()).toStrictEqual([
        "a-1",
        "dan-1",
        "dan-2",
      ]);

      clearCategory("dan", store);

      expect(progressSnapshot(store)).toStrictEqual({
        corecte: ["a-1"],
        gresite: [],
      });
    });

    it("leaves the store untouched for a category without answers", () => {
      const store = createUserStore();
      recordAnswer("a-1", true, store);

      const before = progressSnapshot(store);
      clearCategory("z", store);

      expect(progressSnapshot(store)).toStrictEqual(before);
      expect(store.getRowCount("progress")).toBe(1);
    });
  });

  describe(clearAllProgress, () => {
    it("empties both verdict lists and the table", () => {
      const store = createUserStore();
      recordAnswer("a-1", true, store);
      recordAnswer("dan-3", false, store);

      clearAllProgress(store);

      expect(progressSnapshot(store)).toStrictEqual({
        corecte: [],
        gresite: [],
      });
      expect(store.getRowCount("progress")).toBe(0);
    });
  });

  describe("stored category cells", () => {
    it("groups by the row's categoria cell over the id prefix", () => {
      const store = createUserStore();

      store.setRow("progress", "legacy-1", {
        questionId: "legacy-1",
        categoria: "a",
        verdict: "correct",
        answeredAt: 1,
        attempts: 1,
      });
      store.setRow("progress", "legacy-2", {
        questionId: "legacy-2",
        categoria: "a",
        verdict: "wrong",
        answeredAt: 1,
        attempts: 1,
      });

      const progress = progressSnapshot(store);

      expect(progress).toStrictEqual({
        categorii: { "legacy-1": "a", "legacy-2": "a" },
        corecte: ["legacy-1"],
        gresite: ["legacy-2"],
      });
      expect(categoryStats(progress, "a", 2)).toStrictEqual({
        correct: 1,
        wrong: 1,
        answered: 2,
        total: 2,
        accuracy: 50,
        coverage: 100,
      });
      expect(categoryStats(progress, "legacy").answered).toBe(0);
    });

    it("falls back to the id prefix for a legacy row without a category", () => {
      const store = createUserStore();

      store.setRow("progress", "dan-1", {
        questionId: "dan-1",
        verdict: "correct",
        answeredAt: 1,
        attempts: 1,
      });

      const progress = progressSnapshot(store);

      expect(progress).toStrictEqual({ corecte: ["dan-1"], gresite: [] });
      expect(categoryStats(progress, "dan").correct).toBe(1);
    });

    it("clears a category by the stored cell", () => {
      const store = createUserStore();

      store.setRow("progress", "legacy-1", {
        questionId: "legacy-1",
        categoria: "a",
        verdict: "correct",
        answeredAt: 1,
        attempts: 1,
      });
      store.setRow("progress", "dan-1", {
        questionId: "dan-1",
        categoria: "dan",
        verdict: "wrong",
        answeredAt: 1,
        attempts: 1,
      });

      clearCategory("a", store);

      expect(progressSnapshot(store)).toStrictEqual({
        corecte: [],
        gresite: ["dan-1"],
      });
    });
  });

  describe(categoryStats, () => {
    const fixture: QuizProgress = {
      corecte: ["a-1", "a-2", "b-1", "dan-1"],
      gresite: ["a-3", "b-2"],
    };

    it("matches the old numbers on a fixed fixture", () => {
      expect({
        partial: categoryStats(fixture, "a", 5),
        complete: categoryStats(fixture, "b", 2),
        noTotal: categoryStats(fixture, "dan"),
        empty: categoryStats(fixture, "d", 0),
        overAnswered: categoryStats(fixture, "a", 2),
        missing: categoryStats(fixture, "z", 10),
      }).toStrictEqual({
        partial: {
          correct: 2,
          wrong: 1,
          answered: 3,
          total: 5,
          accuracy: 67,
          coverage: 60,
        },
        complete: {
          correct: 1,
          wrong: 1,
          answered: 2,
          total: 2,
          accuracy: 50,
          coverage: 100,
        },
        noTotal: {
          correct: 1,
          wrong: 0,
          answered: 1,
          total: null,
          accuracy: 100,
          coverage: null,
        },
        empty: {
          correct: 0,
          wrong: 0,
          answered: 0,
          total: 0,
          accuracy: 0,
          coverage: null,
        },
        overAnswered: {
          correct: 2,
          wrong: 1,
          answered: 3,
          total: 2,
          accuracy: 67,
          coverage: 100,
        },
        missing: {
          correct: 0,
          wrong: 0,
          answered: 0,
          total: 10,
          accuracy: 0,
          coverage: 0,
        },
      });
    });

    it("agrees with stats derived from the store", () => {
      const store = createUserStore();
      for (const id of fixture.corecte) {
        recordAnswer(id, true, store);
      }
      for (const id of fixture.gresite) {
        recordAnswer(id, false, store);
      }

      const progress = progressSnapshot(store);

      expect(progress).toStrictEqual(fixture);
      expect(categoryStats(progress, "a", 5)).toStrictEqual(
        categoryStats(fixture, "a", 5)
      );
      expect(categoryStats(progress, "dan")).toStrictEqual(
        categoryStats(fixture, "dan")
      );
    });
  });

  describe(progressSnapshot, () => {
    it("keeps a stable snapshot until progress changes", () => {
      const store = createUserStore();
      const initial = progressSnapshot(store);

      store.setValue("lang", "de");
      expect(progressSnapshot(store)).toBe(initial);

      recordAnswer("a-1", true, store);

      const answered = progressSnapshot(store);
      expect(answered).not.toBe(initial);
      expect(answered).toStrictEqual({ corecte: ["a-1"], gresite: [] });
      expect(categoryStats(answered, "a", 4)).toStrictEqual({
        correct: 1,
        wrong: 0,
        answered: 1,
        total: 4,
        accuracy: 100,
        coverage: 25,
      });
    });
  });

  describe("persistence", () => {
    it("returns the same progress after the store is reopened", async () => {
      const dbName = `urssur-progress-test-reopen-${Math.random().toString(36).slice(2)}`;
      const store = createUserStore();
      const persistence = createStorePersistence(store, dbName);
      await persistence.ready;

      recordAnswer("a-1", true, store);
      recordAnswer("dan-3", false, store);
      const before = progressSnapshot(store);
      await persistence.destroy();

      const reopened = createUserStore();
      const second = createStorePersistence(reopened, dbName);
      await second.ready;

      expect(progressSnapshot(reopened)).toStrictEqual(before);
      expect(progressSnapshot(reopened)).toStrictEqual({
        corecte: ["a-1"],
        gresite: ["dan-3"],
      });

      await second.destroy();
    });
  });
});
