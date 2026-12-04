import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { normalizeSearchText } from "@/lib/db/corpus/search-text";
import { searchCustom } from "@/lib/db/custom-search";
import { userStore } from "@/lib/db/store.ts";
import type { CustomQuestionDraft, Language } from "@/lib/db/types.ts";

import { SearchPageNoDeps } from "./SearchPage.ts";
import type { SearchHit } from "./SearchQuestions.ts";
import { SearchQuestions } from "./SearchQuestions.ts";

const hits: readonly SearchHit[] = [
  {
    id: "a-1",
    categoria: "a",
    text: "Red traffic light",
    lang: "ro",
    source: "corpus",
    position: 0,
    number: 0,
  },
  {
    id: "a-2",
    categoria: "a",
    text: "Roundabout priority",
    lang: "ro",
    source: "corpus",
    position: 0,
    number: 1,
  },
  {
    id: "b-1",
    categoria: "b",
    text: "Roundabout exit",
    lang: "ro",
    source: "corpus",
    position: 0,
    number: 0,
  },
  {
    id: "t-1",
    categoria: "t",
    text: `${Array.from({ length: 80 }, () => "filler").join(" ")} lighthouse`,
    lang: "ro",
    source: "corpus",
    position: 0,
    number: 0,
  },
];

const stubSearch = (
  query: string,
  language: Language,
  store: MergeableStore
): readonly SearchHit[] => {
  const needle = normalizeSearchText(query);
  const corpus = hits.filter((hit) =>
    normalizeSearchText(hit.text).includes(needle)
  );
  const custom = searchCustom(query, store, language, 40).map(
    (result, index) => ({
      ...result,
      number: 2 + index,
    })
  );
  return [...corpus, ...custom];
};

const searchLayer = (
  store: MergeableStore,
  history = Router.memoryHistory("/search")
) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer(),
    SearchQuestions.toLayer(({ language, query }) =>
      Effect.sync(() => stubSearch(query, language, store))
    ),
    Router.memory({ routes: AppRoute, history })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const failingLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer(),
    SearchQuestions.toLayer(() => Effect.fail("The search failed")),
    Router.memory({ routes: AppRoute, url: "/search" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const searchProps = (q = "") => ({
  route: AppRoute.Search({ search: { q } }),
});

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

  beforeEach(() => {
    localStorage.clear();
    store.delTable("customQuestions");
    store.delTable("customContent");
  });

  it.effect("renders the initial hint for an empty query", () => {
    const playEffect = Effect.gen(function* showsTheHint() {
      const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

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
        const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

        yield* play.type(searchbox(), "roundabout");
        yield* play.expect(Locator.text("Se caută…")).toExist();
        yield* TestClock.adjust("400 millis");

        yield* play
          .expect(HtmlLocator.role("heading", { name: "Motociclete" }))
          .toExist();
        yield* play
          .expect(HtmlLocator.role("heading", { name: "Autoturisme" }))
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
      const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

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

      const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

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
      const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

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
      const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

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
      const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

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
      const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

      yield* play.type(searchbox(), "roundabout");
      yield* TestClock.adjust("400 millis");

      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/Ceva nu a funcționat/u);
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(failingLayer(store)));
  });

  it.effect("starts from the search text in the URL", () => {
    const playEffect = Effect.gen(function* readsTheSearch() {
      const play = yield* HtmlPlay.make(
        SearchPageNoDeps,
        searchProps("roundabout")
      );

      yield* play.expect(searchbox()).toHaveValue("roundabout");
      yield* TestClock.adjust("400 millis");

      yield* play
        .expect(HtmlLocator.role("link", { name: /Roundabout priority/u }))
        .toExist();
    }).pipe(Effect.scoped);

    return playEffect.pipe(Effect.provide(searchLayer(store)));
  });

  it.effect(
    "writes the search text into the URL without adding history",
    () => {
      const history = Router.memoryHistory("/search");
      const playEffect = Effect.gen(function* writesTheSearch() {
        const play = yield* HtmlPlay.make(SearchPageNoDeps, searchProps());

        yield* play.type(searchbox(), "roundabout");
        yield* TestClock.adjust("400 millis");

        assert.deepStrictEqual(history.entries(), ["/search?q=roundabout"]);
        assert.strictEqual(history.index(), 0);
      }).pipe(Effect.scoped);

      return playEffect.pipe(Effect.provide(searchLayer(store, history)));
    }
  );
});
