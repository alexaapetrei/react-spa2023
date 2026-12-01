import { beforeEach, describe, expect, it } from "vite-plus/test";

import { customContentRowId } from "@/lib/db/keys";
import { corpusStore, userStore } from "@/lib/db/store";
import type { SearchResult } from "@/lib/db/types";

import { groupByCategoria, searchQuestions } from "./use-search";

const corpusQuestion = (
  id: string,
  categoria: string,
  text: string,
  search: string
): void => {
  const content = { q: text, ans: { a: "da", b: "nu" } };
  corpusStore().setRow("questions", id, {
    id,
    categoria,
    correct: "a",
    ro: content,
    en: content,
    de: content,
    hu: content,
    search,
  });
};

const customQuestion = (
  id: string,
  categoria: string,
  text: string,
  search: string
): void => {
  userStore().setRow("customQuestions", id, {
    categoria,
    correct: "a",
    createdAt: 1,
    updatedAt: 1,
  });
  userStore().setRow("customContent", customContentRowId(id, "ro"), {
    questionId: id,
    lang: "ro",
    text,
    answers: {},
    search,
    imageId: null,
  });
};

const customAlias = (id: string, text: string, search: string): void => {
  userStore().setRow("customContent", `alias-${id}`, {
    questionId: id,
    lang: "ro",
    text,
    answers: {},
    search,
    imageId: null,
  });
};

describe(searchQuestions, () => {
  beforeEach(() => {
    corpusStore().delTable("questions");
    userStore().delTable("customQuestions");
    userStore().delTable("customContent");
  });

  it("merges corpus results before custom results at the same position", () => {
    corpusQuestion("c-1", "a", "Question one", "target");
    customQuestion("u-1", "a", "Custom one", "target");

    const results = searchQuestions("target", "ro");

    expect(
      results.map((result) => `${result.source}:${result.id}`)
    ).toStrictEqual(["corpus:c-1", "custom:u-1"]);
  });

  it("dedupes results by source and id", () => {
    customQuestion("u-1", "a", "Custom one", "target");
    customAlias("u-1", "Custom one", "target");

    const results = searchQuestions("target", "ro");

    expect(results).toHaveLength(1);
    expect(results[0]?.source).toBe("custom");
    expect(results[0]?.id).toBe("u-1");
  });

  it("sorts merged results by match position", () => {
    corpusQuestion("c-late", "a", "Question late", "zzzzztarget");
    customQuestion("u-early", "b", "Custom early", "ztarget");

    const results = searchQuestions("target", "ro");

    expect(results.map((result) => result.id)).toStrictEqual([
      "u-early",
      "c-late",
    ]);
    expect(results.map((result) => result.position)).toStrictEqual([1, 5]);
  });

  it("caps the merged results at the requested limit", () => {
    corpusQuestion("c-0", "a", "Question zero", "target");
    customQuestion("u-1", "a", "Custom one", "ztarget");
    corpusQuestion("c-2", "a", "Question two", "zztarget");

    const results = searchQuestions("target", "ro", 2);

    expect(results).toHaveLength(2);
    expect(results.map((result) => result.id)).toStrictEqual(["c-0", "u-1"]);
  });

  it("returns nothing for a blank query or a non-positive limit", () => {
    corpusQuestion("c-0", "a", "Question zero", "target");
    customQuestion("u-1", "a", "Custom one", "target");

    expect(searchQuestions("", "ro")).toStrictEqual([]);
    expect(searchQuestions("   ", "ro")).toStrictEqual([]);
    expect(searchQuestions("target", "ro", 0)).toStrictEqual([]);
  });
});

describe(groupByCategoria, () => {
  it("groups results by category while preserving their order", () => {
    const results: SearchResult[] = [
      {
        id: "1",
        categoria: "a",
        text: "one",
        lang: "ro",
        source: "corpus",
        position: 0,
      },
      {
        id: "2",
        categoria: "b",
        text: "two",
        lang: "ro",
        source: "custom",
        position: 1,
      },
      {
        id: "3",
        categoria: "a",
        text: "three",
        lang: "ro",
        source: "corpus",
        position: 2,
      },
    ];

    const groups = groupByCategoria(results);

    expect(groups.map((group) => group.categoria)).toStrictEqual(["a", "b"]);
    expect(groups[0]?.results.map((result) => result.id)).toStrictEqual([
      "1",
      "3",
    ]);
    expect(groups[1]?.results.map((result) => result.id)).toStrictEqual(["2"]);
  });

  it("returns no groups for no results", () => {
    expect(groupByCategoria([])).toStrictEqual([]);
  });
});
