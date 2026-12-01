import type { Store } from "tinybase";

import { DATASET_VERSION } from "../schema.ts";
import { corpusStore, userStore } from "../store.ts";
import { buildCorpusRows, isCorpusRow, toRowCells } from "./adapter.ts";
import type { CorpusRow, CorpusSources } from "./adapter.ts";

export const SEED_CHUNK_SIZE = 500;

export type SeedPhase = "idle" | "seeding" | "ready";

export interface SeedState {
  phase: SeedPhase;
  rows: number;
}

export interface SeedResult {
  seeded: boolean;
  rows: number;
  durationMs: number;
}

let phase: SeedPhase = "idle";
let seededRows = 0;
let inFlight: Promise<SeedResult> | undefined;

export const seedState = (): SeedState => ({ phase, rows: seededRows });

const yieldToEventLoop = (): Promise<undefined> => {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  globalThis.setTimeout(() => {
    resolve(undefined);
  }, 0);
  return promise;
};

const loadSources = async (): Promise<CorpusSources> => {
  const [ro, en, de, hu] = await Promise.all([
    import("../../../data/catego.json"),
    import("../../../data/catego-en.json"),
    import("../../../data/catego-de.json"),
    import("../../../data/catego-hu.json"),
  ]);
  return { ro: ro.default, en: en.default, de: de.default, hu: hu.default };
};

const alreadySeeded = (): number | undefined => {
  const rows = corpusStore().getRowCount("questions");
  if (userStore().getValue("datasetVersion") === DATASET_VERSION && rows > 0) {
    return rows;
  }
  return undefined;
};

const prepareRows = async (
  rows: readonly CorpusRow[] | undefined
): Promise<CorpusRow[]> => {
  const prepared =
    rows === undefined ? buildCorpusRows(await loadSources()) : [...rows];
  for (const row of prepared) {
    if (!isCorpusRow(row)) {
      throw new Error(
        `Invalid corpus row: ${String((row as { id?: unknown }).id)}`
      );
    }
  }
  return prepared;
};

const writeChunk = (store: Store, chunk: readonly CorpusRow[]): void => {
  store.transaction(() => {
    for (const row of chunk) {
      store.setRow("questions", row.id, toRowCells(row));
    }
  });
};

const writeRowsFrom = async (
  store: Store,
  rows: readonly CorpusRow[],
  start: number
): Promise<void> => {
  if (start >= rows.length) {
    return;
  }
  writeChunk(store, rows.slice(start, start + SEED_CHUNK_SIZE));
  const next = start + SEED_CHUNK_SIZE;
  if (next >= rows.length) {
    return;
  }
  await yieldToEventLoop();
  await writeRowsFrom(store, rows, next);
};

const writeRows = async (rows: readonly CorpusRow[]): Promise<void> => {
  const store = corpusStore();
  store.transaction(() => {
    store.delTable("questions");
  });
  await writeRowsFrom(store, rows, 0);
};

const runSeed = async (
  rows: readonly CorpusRow[] | undefined,
  startedAt: number
): Promise<SeedResult> => {
  const prepared = await prepareRows(rows);
  await writeRows(prepared);
  userStore().setValue("datasetVersion", DATASET_VERSION);
  phase = "ready";
  seededRows = prepared.length;
  return {
    seeded: true,
    rows: prepared.length,
    durationMs: performance.now() - startedAt,
  };
};

const trackSeed = async (running: Promise<SeedResult>): Promise<SeedResult> => {
  try {
    return await running;
  } catch (error) {
    phase = "idle";
    throw error;
  } finally {
    inFlight = undefined;
  }
};

export const seedCorpus = (
  rows?: readonly CorpusRow[]
): Promise<SeedResult> => {
  if (inFlight !== undefined) {
    return inFlight;
  }
  const startedAt = performance.now();
  const existing = alreadySeeded();
  if (existing !== undefined) {
    phase = "ready";
    seededRows = existing;
    return Promise.resolve({
      seeded: false,
      rows: existing,
      durationMs: performance.now() - startedAt,
    });
  }
  phase = "seeding";
  inFlight = trackSeed(runSeed(rows, startedAt));
  return inFlight;
};
