import { describe, expect, it } from "vite-plus/test";

import type { Catego } from "../../quiz-types.ts";
import { buildCorpusRows, isCorpusRow, toRowCells } from "./adapter.ts";
import type { CorpusSources } from "./adapter.ts";

const question = (
  id: string,
  q: string,
  ans: Record<string, string>,
  v: string,
  i?: number
): Catego[string][number] =>
  i === undefined ? { id, q, ans, v } : { id, q, ans, v, i };

const sources: CorpusSources = {
  ro: {
    a: [
      question("a-1", "Șoseaua principală", { a: "Da", b: "Nu" }, "a,c", 12),
      question("a-2", "Fără imagine", { a: "unu", b: "doi" }, "b"),
      question("a-3", "Doar română", { a: "unu" }, "a"),
    ],
    b: [question("b-1", "Semaforul", { a: "Roșu" }, "a", 0)],
  },
  en: {
    a: [
      question("a-1", "Main road", { a: "Yes", b: "No" }, "a", 12),
      question("a-2", "No picture", { a: "one", b: "two" }, "b"),
    ],
    b: [question("b-1", "Traffic light", { a: "Red" }, "a", 0)],
  },
  de: {
    a: [
      question("a-1", "Hauptstraße", { a: "Ja", b: "Nein" }, "a", 12),
      question("a-2", "Kein Bild", { a: "eins", b: "zwei" }, "b"),
    ],
    b: [question("b-1", "Ampel", { a: "Rot" }, "a", 0)],
  },
  hu: {
    a: [
      question("a-1", "Főút", { a: "Igen", b: "Nem" }, "a", 12),
      question("a-2", "Nincs kép", { a: "egy", b: "kettő" }, "b"),
    ],
    b: [question("b-1", "Jelzőlámpa", { a: "Piros" }, "a", 0)],
  },
};

describe(buildCorpusRows, () => {
  it("merges the same question id across four languages", () => {
    const rows = buildCorpusRows(sources);
    const row = rows.find((candidate) => candidate.id === "a-1");

    expect(row).toStrictEqual({
      id: "a-1",
      categoria: "a",
      correct: "ac",
      i: 12,
      ro: { q: "Șoseaua principală", ans: { a: "Da", b: "Nu" } },
      en: { q: "Main road", ans: { a: "Yes", b: "No" } },
      de: { q: "Hauptstraße", ans: { a: "Ja", b: "Nein" } },
      hu: { q: "Főút", ans: { a: "Igen", b: "Nem" } },
      search: row?.search,
    });
    expect({
      soseauaPrincipala: row?.search?.includes("soseaua principala") ?? false,
      mainRoad: row?.search?.includes("main road") ?? false,
      hauptstrasse: row?.search?.includes("hauptstrasse") ?? false,
      fout: row?.search?.includes("fout") ?? false,
      categoria: row?.search?.includes("a") ?? false,
    }).toStrictEqual({
      soseauaPrincipala: true,
      mainRoad: true,
      hauptstrasse: true,
      fout: true,
      categoria: true,
    });
  });

  it("keeps question order, category and optional image index", () => {
    const rows = buildCorpusRows(sources);

    expect(rows.map((row) => row.id)).toStrictEqual([
      "a-1",
      "a-2",
      "a-3",
      "b-1",
    ]);
    expect(rows.find((row) => row.id === "a-2")?.i).toBeUndefined();
    expect(rows.find((row) => row.id === "b-1")?.i).toBe(0);
    expect(rows.find((row) => row.id === "a-3")?.categoria).toBe("a");
    expect(rows.find((row) => row.id === "b-1")?.categoria).toBe("b");
  });

  it("falls back to the canonical language when a translation is missing", () => {
    const row = buildCorpusRows(sources).find(
      (candidate) => candidate.id === "a-3"
    );

    expect(row?.ro).toStrictEqual({ q: "Doar română", ans: { a: "unu" } });
    expect(row?.en).toStrictEqual({ q: "Doar română", ans: { a: "unu" } });
    expect(row?.de).toStrictEqual({ q: "Doar română", ans: { a: "unu" } });
    expect(row?.hu).toStrictEqual({ q: "Doar română", ans: { a: "unu" } });
  });

  it("includes ids that only exist outside the canonical language", () => {
    const rows = buildCorpusRows({
      ...sources,
      en: { extra: [question("en-1", "English only", { a: "Answer" }, "a")] },
    });

    expect(rows.find((row) => row.id === "en-1")).toMatchObject({
      categoria: "extra",
      en: { q: "English only", ans: { a: "Answer" } },
    });
  });

  it("emits schema-ready cells without undefined image indexes", () => {
    const rows = buildCorpusRows(sources);
    const withImage = rows.find((row) => row.id === "a-1");
    const withoutImage = rows.find((row) => row.id === "a-2");

    expect(withImage && toRowCells(withImage).i).toBe(12);
    expect("i" in toRowCells(withoutImage!)).toBeFalsy();
    expect(rows.every(isCorpusRow)).toBeTruthy();
  });
});

describe(isCorpusRow, () => {
  it("rejects cells that the schema would silently drop", () => {
    const [row] = buildCorpusRows(sources);

    expect(isCorpusRow(row)).toBeTruthy();
    expect(isCorpusRow({ ...row, search: 7 })).toBeFalsy();
    expect(isCorpusRow({ ...row, i: "12" })).toBeFalsy();
    expect(isCorpusRow({ ...row, ro: { q: 1, ans: {} } })).toBeFalsy();
    expect(isCorpusRow({ ...row, en: { q: "Ok", ans: { a: 1 } } })).toBeFalsy();
  });
});
