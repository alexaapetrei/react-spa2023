import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { createStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { ThemeService, createTheme } from "@/app/services/theme.ts";
import { UserData } from "@/app/services/user-data.ts";
import type { Catego } from "@/lib/quiz-types";

import { App } from "../App.ts";

const emptyCategoria: Catego = {};

const makeLayer = (url = "/") =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(createStore()),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(emptyCategoria)),
    Router.memory({ routes: AppRoute, url })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const props = { route: AppRoute.Home() };

describe("App shell", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("switches the theme and the language from the left rail", () =>
    Effect.gen(function* changesPreferences() {
      const play = yield* HtmlPlay.make(App, props);

      yield* play
        .expect(HtmlLocator.role("heading", { name: "acasă" }))
        .toExist();

      yield* play.click(HtmlLocator.role("button", { name: "Întunecat" }));
      assert.isTrue(document.documentElement.classList.contains("dark"));

      yield* play.click(HtmlLocator.role("button", { name: "Română" }));
      yield* play.click(Locator.text("English"));

      yield* play
        .expect(HtmlLocator.role("heading", { name: "home" }))
        .toExist();
      yield* play.expect(Locator.text("Driving theory tests")).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("keys the document title by the language", () =>
    Effect.gen(function* titlesThePage() {
      const play = yield* HtmlPlay.make(App, { route: AppRoute.Sets() });

      assert.strictEqual(play.root.head().title, "Seturi · UrsSur");

      yield* play.click(HtmlLocator.role("button", { name: "Română" }));
      yield* play.click(Locator.text("English"));
      assert.strictEqual(play.root.head().title, "Sets · UrsSur");

      yield* play.click(HtmlLocator.role("button", { name: "English" }));
      yield* play.click(Locator.text("Română"));
      assert.strictEqual(play.root.head().title, "Seturi · UrsSur");
    }).pipe(Effect.scoped, Effect.provide(makeLayer("/sets")))
  );

  it.effect("toggles the sidebar from the keyboard and the header", () =>
    Effect.gen(function* togglesSidebar() {
      const play = yield* HtmlPlay.make(App, props);

      yield* play.expect(Locator.attr("data-state", "expanded")).toExist();
      yield* play
        .expect(Locator.attr("class", /max-md:translate-x-72/u))
        .toBeAbsent();

      yield* play.press("b", { ctrl: true });

      yield* play.expect(Locator.attr("data-state", "collapsed")).toExist();
      yield* play
        .expect(Locator.attr("class", /max-md:translate-x-72/u))
        .toExist();

      yield* play.click(HtmlLocator.role("button", { name: "Meniu" }));

      yield* play.expect(Locator.attr("data-state", "expanded")).toExist();
      yield* play
        .expect(Locator.attr("class", /max-md:translate-x-72/u))
        .toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );
});
