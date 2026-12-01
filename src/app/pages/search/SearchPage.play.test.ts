import { Query } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import type { Store } from "tinybase";
import { afterAll, beforeAll, beforeEach, describe } from "vite-plus/test";

import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { corpusStore, userStore } from "@/lib/db/store.ts";
import type { CustomQuestionDraft } from "@/lib/db/types.ts";

import { SearchPageNoDeps } from "./SearchPage.ts";
import { SearchQuestions, searchAll } from "./SearchQuestions.ts";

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

const searchLayer = (store: Store) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer(),
    SearchQuestions.toLayer(({ language, query }) =>
      Effect.sync(() => searchAll(query, language))
    )
  ).pipe(Layer.provideMerge(TestHost.layer()));

const failingLayer = (store: Store) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer(),
    SearchQuestions.toLayer(() => Effect.fail("The search failed"))
  ).pipe(Layer.provideMerge(TestHost.layer()));

const searchbox = () =>
  HtmlLocator.role("searchbox", { name: "Caută întrebări" });

const customDraft = (text: string): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: { text: { ro: text } },
  ans: {
    a: { text: { ro: "Listen" } },
    b: { text: { ro: "Ignore" } },
  },
});

describe(SearchPageNoDeps, () => {
  const store = userStore();

  beforeAll(() => {
    corpusStore().delTable("questions");
    corpusQuestion("a-1", "a", "Red traffic light", "red traffic light stop");
    corpusQuestion("a-2", "a", "Roundabout priority", "roundabout priority");
    corpusQuestion("b-1", "b", "Roundabout exit", "roundabout exit");
    corpusQuestion(
      "t-1",
      "t",
      `${Array.from({ length: 80 }, () => "filler").join(" ")} lighthouse`,
      "lighthouse"
    );
  });

  beforeEach(() => {
    localStorage.clear();
    store.delTable("customQuestions");
    store.delTable("customContent");
  });

  afterAll(() => {
    corpusStore().delTable("questions");
  });

  it.effect("renders the initial hint for an empty query", () => {
    const playEffect = Effect.gen(function* showsTheHint() {
      const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

      yield* play
        .expect(
          Locator.text(
            "Scrie un cuvânt pentru a căuta în setul inclus și în întrebările tale."
          )
        )
        .toExist();
      yield* play.expect(searchbox()).toHaveValue("");
      yield* play.expect(Locator.text("Se caută…")).toBeAbsent();
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(searchLayer(store)));
  });

  it.effect(
    "groups matches by category and links to the question index",
    () => {
      const playEffect = Effect.gen(function* groupsMatches() {
        const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

        yield* play.type(searchbox(), "roundabout");
        yield* play.expect(Locator.text("Se caută…")).toExist();
        yield* TestClock.adjust("400 millis");

        yield* play
          .expect(HtmlLocator.role("heading", { name: "A" }))
          .toExist();
        yield* play
          .expect(HtmlLocator.role("heading", { name: "B" }))
          .toExist();

        yield* play
          .expect(HtmlLocator.role("link", { name: /Roundabout priority/u }))
          .toHaveAttribute("href", "/categoria/a/1");
        yield* play
          .expect(HtmlLocator.role("link", { name: /Roundabout exit/u }))
          .toHaveAttribute("href", "/categoria/b/0");
      }).pipe(Effect.scoped);

      return playEffect.pipe(Effect.provide(searchLayer(store)));
    }
  );

  it.effect("highlights the matched term", () => {
    const playEffect = Effect.gen(function* highlightsMatches() {
      const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

      yield* play.type(searchbox(), "exit");
      yield* TestClock.adjust("400 millis");

      yield* play.expect(Locator.tag("mark")).toHaveText("exit");
      yield* play
        .expect(Locator.tag("mark"))
        .toHaveAttribute("class", /bg-accent/u);
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(searchLayer(store)));
  });

  it.effect("finds a custom question by a term only it holds", () => {
    const playEffect = Effect.gen(function* findsCustomQuestion() {
      const userData = yield* UserData;
      yield* userData.saveCustomQuestion(customDraft("Xylophone lesson"));

      const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

      yield* play.type(searchbox(), "xylophone");
      yield* TestClock.adjust("400 millis");

      yield* play
        .expect(HtmlLocator.role("link", { name: /Xylophone lesson/u }))
        .toHaveAttribute("href", "/categoria/a/2");
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(searchLayer(store)));
  });

  it.effect("renders the no-results state for a query with no matches", () => {
    const playEffect = Effect.gen(function* reportsNoResults() {
      const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

      yield* play.type(searchbox(), "zzzznope");
      yield* TestClock.adjust("400 millis");

      yield* play
        .expect(Locator.text("Nicio întrebare nu corespunde"))
        .toExist();
      yield* play.expect(Locator.attr("href", "/categoria/a/0")).toBeAbsent();
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(searchLayer(store)));
  });

  it.effect("cuts a long snippet around the match with ellipses", () => {
    const playEffect = Effect.gen(function* cutsTheSnippet() {
      const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

      yield* play.type(searchbox(), "lighthouse");
      yield* TestClock.adjust("400 millis");

      const link = HtmlLocator.role("link", { name: /lighthouse/u });

      yield* play.expect(link).toHaveText(/^…/u);
      yield* play.expect(link).toHaveText(/lighthouse/u);
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(searchLayer(store)));
  });

  it.effect("searches again after a custom question is saved", () => {
    const playEffect = Effect.gen(function* searchesAgain() {
      const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

      yield* play.type(searchbox(), "xylophone");
      yield* TestClock.adjust("400 millis");
      yield* play
        .expect(Locator.text("Nicio întrebare nu corespunde"))
        .toExist();

      const userData = yield* UserData;
      yield* userData.saveCustomQuestion(customDraft("Xylophone lesson"));

      yield* TestClock.adjust("600 millis");
      yield* play.expect(searchbox()).toHaveValue("xylophone");
      yield* TestClock.adjust("600 millis");

      yield* play
        .expect(HtmlLocator.role("link", { name: /Xylophone lesson/u }))
        .toHaveAttribute("href", "/categoria/a/2");
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(searchLayer(store)));
  });

  it.effect("surfaces a failing search", () => {
    const playEffect = Effect.gen(function* reportsFailure() {
      const play = yield* HtmlPlay.make(SearchPageNoDeps, {});

      yield* play.type(searchbox(), "roundabout");
      yield* TestClock.adjust("400 millis");

      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/Ceva nu a funcționat/u);
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(failingLayer(store)));
  });
});
