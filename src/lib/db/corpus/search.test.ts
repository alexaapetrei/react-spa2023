import { describe, expect, it } from "vite-plus/test";

import type { Catego } from "../../quiz-types.ts";
import { corpusFrom } from "./corpus.ts";
import { searchCorpus } from "./search.ts";

const answers = { a: "da", b: "nu" };

const question = (id: string, q: string, ans = answers) => ({
  id,
  q,
  ans,
  v: "a",
});

const corpus = corpusFrom(
  {
    a: [
      question("a-1", "Red traffic light"),
      question("a-2", "Roundabout priority"),
      question("a-3", "Sign with a lighthouse", {
        a: "lighthouse",
        b: "tower",
      }),
    ],
    b: [question("b-1", "Roundabout exit")],
  } satisfies Catego,
  "ro"
);

describe(searchCorpus, () => {
  it("returns nothing for an empty query", () => {
    expect(searchCorpus(corpus, "   ", "ro")).toStrictEqual([]);
  });

  it("matches the question text", () => {
    const [hit] = searchCorpus(corpus, "roundabout priority", "ro");

    expect(hit).toMatchObject({
      id: "a-2",
      categoria: "a",
      text: "Roundabout priority",
      number: 1,
    });
  });

  it("matches terms in any order", () => {
    expect(
      searchCorpus(corpus, "priority roundabout", "ro").map((hit) => hit.id)
    ).toStrictEqual(["a-2"]);
  });

  it("matches answers, not only the question", () => {
    expect(
      searchCorpus(corpus, "lighthouse", "ro").map((hit) => hit.id)
    ).toContain("a-3");
  });

  it("matches the category name", () => {
    expect(
      searchCorpus(corpus, "exit", "ro").map((hit) => hit.id)
    ).toStrictEqual(["b-1"]);
  });

  it("numbers each hit by its position in the category", () => {
    const hits = searchCorpus(corpus, "roundabout", "ro");

    expect(hits.map((hit) => [hit.id, hit.number])).toStrictEqual([
      ["a-2", 1],
      ["b-1", 0],
    ]);
  });

  it("ignores the accents in the query", () => {
    expect(
      searchCorpus(corpus, "ÎNTREBARE", "ro").map((hit) => hit.id)
    ).toStrictEqual([]);
  });

  it("caps the results", () => {
    expect(searchCorpus(corpus, "roundabout", "ro", 1)).toHaveLength(1);
  });

  it("finds nothing when a term is missing", () => {
    expect(searchCorpus(corpus, "roundabout lighthouse", "ro")).toStrictEqual(
      []
    );
  });
});
