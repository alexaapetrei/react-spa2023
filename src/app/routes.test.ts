import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  AppRoute,
  documentTitle,
  isPastLastQuestion,
  parseQuestionLocation,
} from "./routes.ts";

describe("route links", () => {
  it("fills the default category and question number into a link", () => {
    expect(AppRoute.Categoria.href({ params: {} })).toBe("/categoria/b/0");
  });

  it("prints the params it is given", () => {
    expect(
      AppRoute.Categoria.href({ params: { categoria: "a", nr: "12" } })
    ).toBe("/categoria/a/12");
  });
});

const searchOf = (href: string) => {
  const route = Option.getOrThrow(AppRoute.parse(href));
  if (route._tag !== "Search") {
    throw new Error("Expected the search route");
  }
  return route.search;
};

describe("search route", () => {
  it("round-trips the search text through the URL", () => {
    const href = AppRoute.Search.href({ search: { q: "roundabout" } });
    expect(href).toBe("/search?q=roundabout");
    expect(searchOf(href).q).toBe("roundabout");
  });

  it("leaves an absent search text out of the URL", () => {
    const href = AppRoute.Search.href({});
    expect(href).toBe("/search");
    expect(searchOf(href).q).toBeUndefined();
  });
});

const customQuestionsSearchOf = (href: string) => {
  const route = Option.getOrThrow(AppRoute.parse(href));
  if (route._tag !== "CustomQuestions") {
    throw new Error("Expected the custom questions route");
  }
  return route.search;
};

describe("custom questions route", () => {
  it("round-trips the preselected category through the URL", () => {
    const href = AppRoute.CustomQuestions.href({
      search: { category: "01j8z6m8c9x4q2v7w3t5y6b1n0" },
    });
    expect(href).toBe("/intrebari?category=01j8z6m8c9x4q2v7w3t5y6b1n0");
    expect(customQuestionsSearchOf(href).category).toBe(
      "01j8z6m8c9x4q2v7w3t5y6b1n0"
    );
  });

  it("leaves an absent category out of the URL", () => {
    const href = AppRoute.CustomQuestions.href({});
    expect(href).toBe("/intrebari");
    expect(customQuestionsSearchOf(href).category).toBeUndefined();
  });
});

describe(documentTitle, () => {
  it("names the question the header shows", () => {
    expect(
      documentTitle(
        "ro",
        AppRoute.Categoria({ params: { categoria: "d", nr: "0" } })
      )
    ).toBe("D · Întrebarea 1 · UrsSur");
    expect(
      documentTitle(
        "ro",
        AppRoute.Categoria({ params: { categoria: "d", nr: "1" } })
      )
    ).toBe("D · Întrebarea 2 · UrsSur");
  });

  it("names the retake mode", () => {
    expect(
      documentTitle(
        "en",
        AppRoute.Retake({ params: { categoria: "d", nr: "0" } })
      )
    ).toBe("D · Retake · UrsSur");
  });

  it("keeps the page title for other routes", () => {
    expect(documentTitle("en", AppRoute.Sets())).toBe("Sets · UrsSur");
  });
});

describe(parseQuestionLocation, () => {
  it("normalizes a category and a question number", () => {
    expect(parseQuestionLocation({ categoria: "A", nr: "3" })).toStrictEqual({
      _tag: "Question",
      categoria: "a",
      nr: 3,
    });
  });

  it("keeps the first question of the default category reachable", () => {
    expect(parseQuestionLocation({ categoria: "b", nr: "0" })).toStrictEqual({
      _tag: "Question",
      categoria: "b",
      nr: 0,
    });
  });

  it("accepts an unknown category as a route slug", () => {
    expect(parseQuestionLocation({ categoria: "zz", nr: "1" })).toStrictEqual({
      _tag: "Question",
      categoria: "zz",
      nr: 1,
    });
  });

  it("reports a question number that is not an integer", () => {
    expect(parseQuestionLocation({ categoria: "a", nr: "1.5" })).toStrictEqual({
      _tag: "InvalidNumber",
      nr: "1.5",
    });
    expect(parseQuestionLocation({ categoria: "a", nr: "abc" })).toStrictEqual({
      _tag: "InvalidNumber",
      nr: "abc",
    });
  });

  it("reports a negative question number", () => {
    expect(parseQuestionLocation({ categoria: "a", nr: "-1" })).toStrictEqual({
      _tag: "InvalidNumber",
      nr: "-1",
    });
  });
});

describe(isPastLastQuestion, () => {
  it("keeps in-range numbers on the question screen", () => {
    expect(isPastLastQuestion(0, 395)).toBeFalsy();
    expect(isPastLastQuestion(394, 395)).toBeFalsy();
  });

  it("marks the total and anything beyond it as finished", () => {
    expect(isPastLastQuestion(395, 395)).toBeTruthy();
    expect(isPastLastQuestion(400, 395)).toBeTruthy();
  });
});
