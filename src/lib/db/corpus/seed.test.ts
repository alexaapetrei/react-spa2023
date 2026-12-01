import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { buildCorpusRows } from "./adapter.ts";
import type { CorpusRow, CorpusSources } from "./adapter.ts";
import { SEED_CHUNK_SIZE, seedCorpus, seedState } from "./seed.ts";
import { DATASET_VERSION } from "../schema.ts";
import { corpusStore, userStore } from "../store.ts";

const makeSources = (count: number, prefix = "q"): CorpusSources => {
  const questions = Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index}`,
    q: `Intrebare ${prefix} ${index}`,
    ans: { a: "Da", b: "Nu" },
    v: "a",
    i: index,
  }));
  const translated = (lang: string) =>
    questions.map((entry) => ({
      ...entry,
      q: `${lang} question ${entry.id}`,
      ans: { a: `${lang} yes`, b: `${lang} no` },
    }));
  return {
    ro: { a: questions },
    en: { a: translated("en") },
    de: { a: translated("de") },
    hu: { a: translated("hu") },
  };
};

const resetStores = (): void => {
  corpusStore().delTable("questions");
  userStore().setValue("datasetVersion", 0);
};

beforeEach(resetStores);

describe("seedCorpus", () => {
  it("starts idle", () => {
    expect(seedState()).toEqual({ phase: "idle", rows: 0 });
  });

  it("writes every row and sets the dataset version", async () => {
    const rows = buildCorpusRows(makeSources(3));
    const result = await seedCorpus(rows);

    expect(result).toMatchObject({ seeded: true, rows: 3 });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(corpusStore().getRowCount("questions")).toBe(3);
    expect(userStore().getValue("datasetVersion")).toBe(DATASET_VERSION);
    expect(corpusStore().getCell("questions", "q-0", "en")).toEqual({
      q: "en question q-0",
      ans: { a: "en yes", b: "en no" },
    });
    expect(corpusStore().getCell("questions", "q-0", "i")).toBe(0);
    expect(seedState()).toEqual({ phase: "ready", rows: 3 });
  });

  it("skips the second call while the dataset version matches", async () => {
    await seedCorpus(buildCorpusRows(makeSources(3)));
    const replacement = buildCorpusRows(makeSources(5, "other"));
    const second = await seedCorpus(replacement);

    expect(second.seeded).toBe(false);
    expect(second.rows).toBe(3);
    expect(corpusStore().getRowCount("questions")).toBe(3);
    expect(corpusStore().hasRow("questions", "other-0")).toBe(false);
  });

  it("sets the dataset version only after the last chunk commits", async () => {
    const rows = buildCorpusRows(makeSources(SEED_CHUNK_SIZE + 1));
    const running = seedCorpus(rows);

    expect(seedState().phase).toBe("seeding");
    expect(userStore().getValue("datasetVersion")).toBe(0);
    expect(corpusStore().getRowCount("questions")).toBe(0);

    await running;
    expect(userStore().getValue("datasetVersion")).toBe(DATASET_VERSION);
    expect(corpusStore().getRowCount("questions")).toBe(SEED_CHUNK_SIZE + 1);
    expect(seedState()).toEqual({ phase: "ready", rows: SEED_CHUNK_SIZE + 1 });
  });

  it("writes a large fixture in more than one transaction", async () => {
    const store = corpusStore();
    let transactions = 0;
    const listenerId = store.addDidFinishTransactionListener(() => {
      transactions += 1;
    });

    await seedCorpus(buildCorpusRows(makeSources(SEED_CHUNK_SIZE * 2 + 1)));

    store.delListener(listenerId);
    expect(transactions).toBeGreaterThan(1);
  });

  it("shares one in-flight promise between concurrent calls", async () => {
    const rows = buildCorpusRows(makeSources(SEED_CHUNK_SIZE + 10));
    const first = seedCorpus(rows);
    const second = seedCorpus(rows);

    expect(second).toBe(first);
    const [left, right] = await Promise.all([first, second]);
    expect(right).toBe(left);
    expect(corpusStore().getRowCount("questions")).toBe(SEED_CHUNK_SIZE + 10);
    expect(userStore().getValue("datasetVersion")).toBe(DATASET_VERSION);
  });

  it("rejects malformed rows before writing anything", async () => {
    const rows = buildCorpusRows(makeSources(1));
    const broken = [{ ...rows[0], search: 7 }] as unknown as CorpusRow[];

    await expect(seedCorpus(broken)).rejects.toThrow("Invalid corpus row");
    expect(corpusStore().getRowCount("questions")).toBe(0);
    expect(userStore().getValue("datasetVersion")).toBe(0);
    expect(seedState().phase).toBe("idle");
  });

  it("re-seeds when the dataset version is reset even with rows present", async () => {
    await seedCorpus(buildCorpusRows(makeSources(2)));
    userStore().setValue("datasetVersion", 0);
    const result = await seedCorpus(buildCorpusRows(makeSources(4, "next")));

    expect(result).toMatchObject({ seeded: true, rows: 4 });
    expect(corpusStore().hasRow("questions", "q-0")).toBe(false);
    expect(corpusStore().getRowCount("questions")).toBe(4);
  });
});
