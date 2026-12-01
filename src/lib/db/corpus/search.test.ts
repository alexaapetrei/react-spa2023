import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { corpusStore, userStore } from "../store.ts";
import { buildCorpusRows, toRowCells } from "./adapter.ts";
import type { CorpusSources } from "./adapter.ts";
import { searchCorpus } from "./search.ts";

const question = (
  id: string,
  q: string,
  answers: [string, string]
): CorpusSources["ro"][string][number] => ({
  id,
  q,
  ans: { a: answers[0], b: answers[1] },
  v: "a",
});

const filler = "umplutura ".repeat(30);

const sources: CorpusSources = {
  ro: {
    a: [
      question("road-1", "Frâna de mână", ["Trasă", "Lăsată"]),
      question("road-2", "Cum funcționează frâna de serviciu", [
        "Pedală",
        "Manetă",
      ]),
      question("light-1", "Semaforul roșu", ["Oprire", "Trecere"]),
      question("long-1", `${filler}ampel`, ["Lung", "Scurt"]),
    ],
    b: [question("limit-1", "Limita de viteză", ["50", "90"])],
  },
  en: {
    a: [
      question("road-1", "Handbrake", ["Pulled", "Released"]),
      question("road-2", "How the service brake works", ["Pedal", "Lever"]),
      question("light-1", "Red traffic light", ["Stop", "Go"]),
      question("long-1", "Long question", ["Long", "Short"]),
    ],
    b: [question("limit-1", "Speed limit", ["50", "90"])],
  },
  de: {
    a: [
      question("road-1", "Handbremse", ["Gezogen", "Gelöst"]),
      question("road-2", "Wie die Betriebsbremse funktioniert", [
        "Pedal",
        "Hebel",
      ]),
      question("light-1", "Rote Ampel", ["Halt", "Fahren"]),
      question("long-1", "Lange Frage", ["Lang", "Kurz"]),
    ],
    b: [question("limit-1", "Geschwindigkeitsbegrenzung", ["50", "90"])],
  },
  hu: {
    a: [
      question("road-1", "Kézifék", ["Behúzva", "Elengedve"]),
      question("road-2", "Hogyan működik a szervizfék", ["Pedál", "Kar"]),
      question("light-1", "Piros lámpa", ["Stop", "Menj"]),
      question("long-1", "Hosszú kérdés", ["Hosszú", "Rövid"]),
    ],
    b: [question("limit-1", "Sebességkorlátozás", ["50", "90"])],
  },
};

const loadFixture = (): void => {
  const store = corpusStore();
  store.delTable("questions");
  for (const row of buildCorpusRows(sources)) {
    store.setRow("questions", row.id, toRowCells(row));
  }
  userStore().setValue("lang", "ro");
};

describe(searchCorpus, () => {
  beforeEach(loadFixture);

  it("ranks matches by position in the active language", () => {
    const results = searchCorpus("frana", "ro");

    expect(results.slice(0, 2).map((result) => result.id)).toStrictEqual([
      "road-1",
      "road-2",
    ]);
    expect(results[0]).toMatchObject({
      id: "road-1",
      categoria: "a",
      text: "Frâna de mână",
      lang: "ro",
      source: "corpus",
      position: 0,
    });
  });

  it("ranks active-language matches ahead of matches in other languages", () => {
    const results = searchCorpus("ampel", "ro");

    expect(results.map((result) => result.id)).toStrictEqual([
      "long-1",
      "light-1",
    ]);
    expect(results[0]!.text.startsWith("umplutura")).toBeTruthy();
    expect(results[1]?.text).toBe("Semaforul roșu");
  });

  it("selects text and language from the requested language", () => {
    const german = searchCorpus("handbremse", "de");
    const romanian = searchCorpus("handbremse", "ro");

    expect(german[0]).toMatchObject({
      id: "road-1",
      text: "Handbremse",
      lang: "de",
    });
    expect(romanian[0]).toMatchObject({
      id: "road-1",
      text: "Frâna de mână",
      lang: "ro",
    });
  });

  it("falls back to the user store language when none is passed", () => {
    userStore().setValue("lang", "de");
    const results = searchCorpus("ampel");

    expect(results[0]).toMatchObject({
      id: "light-1",
      text: "Rote Ampel",
      lang: "de",
    });
  });

  it("matches across languages while keeping the active text", () => {
    const results = searchCorpus("geschwindigkeit", "ro");

    expect(results[0]).toMatchObject({
      id: "limit-1",
      text: "Limita de viteză",
      lang: "ro",
      categoria: "b",
    });
  });

  it("caps the result list at the limit", () => {
    expect(searchCorpus("frana", "ro", 1)).toHaveLength(1);
    expect(searchCorpus("frana", "ro", 0)).toStrictEqual([]);
    expect(searchCorpus("frana", "ro", -3)).toStrictEqual([]);
  });

  it("returns nothing for an empty or whitespace-only query", () => {
    expect(searchCorpus("", "ro")).toStrictEqual([]);
    expect(searchCorpus("   \n\t ", "ro")).toStrictEqual([]);
  });

  it("returns nothing when no cell contains the query", () => {
    expect(searchCorpus("zzzzzz", "ro")).toStrictEqual([]);
  });

  it("requires every term to appear", () => {
    expect(searchCorpus("frana mana", "ro")[0]?.id).toBe("road-1");
    expect(searchCorpus("frana semafor", "ro")).toStrictEqual([]);
  });
});
