import "fake-indexeddb/auto";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createStorePersistence } from "./persist.ts";
import type { CategoryStats, QuizProgress } from "./progress.ts";
import {
  categoryOf,
  categoryStats,
  clearAllProgress,
  clearCategory,
  progressSnapshot,
  recordAnswer,
  useCategoryStats,
  useProgress,
} from "./progress.ts";
import { createUserStore } from "./store.ts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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

      expect(progressSnapshot(store)).toBe(before);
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

  describe(useProgress, () => {
    it("keeps a stable snapshot and recomputes only when progress changes", () => {
      const store = createUserStore();
      const snapshots: QuizProgress[] = [];
      const stats: CategoryStats[] = [];

      const Probe = (): null => {
        snapshots.push(useProgress(store));
        stats.push(useCategoryStats("a", 4, store));
        return null;
      };

      const root = createRoot(document.createElement("div"));

      act(() => root.render(createElement(Probe)));
      const initial = snapshots.at(-1)!;
      act(() => root.render(createElement(Probe)));

      expect({ stableSnapshot: snapshots.at(-1) === initial }).toStrictEqual({
        stableSnapshot: true,
      });

      act(() => {
        store.setValue("lang", "de");
      });
      act(() => root.render(createElement(Probe)));

      expect({
        stableSnapshot: snapshots.at(-1) === initial,
        stats: stats.at(-1),
      }).toStrictEqual({
        stableSnapshot: true,
        stats: categoryStats(initial, "a", 4),
      });

      act(() => recordAnswer("a-1", true, store));

      const answered = snapshots.at(-1)!;
      expect({
        replacedSnapshot: answered !== initial,
        answered,
        stats: stats.at(-1),
      }).toStrictEqual({
        replacedSnapshot: true,
        answered: { corecte: ["a-1"], gresite: [] },
        stats: {
          correct: 1,
          wrong: 0,
          answered: 1,
          total: 4,
          accuracy: 100,
          coverage: 25,
        },
      });

      act(() => root.unmount());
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
