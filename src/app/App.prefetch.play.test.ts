import { Query, Router } from "@effect/ui";
import type { MessageLog } from "@effect/ui";
import { HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import {
  RailPreference,
  createRailPreference,
} from "@/app/services/rail-preference.ts";
import { ThemeService, createTheme } from "@/app/services/theme.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { createUserStore } from "@/lib/db/store.ts";
import type { Catego } from "@/lib/quiz-types";

import { App } from "./App.ts";

const categoryHref = AppRoute.Categoria.href({
  params: { categoria: "a", nr: "0" },
});

const layer = (fetchCategoria: () => Effect.Effect<Catego, string>) => {
  const store = createUserStore();
  return Layer.mergeAll(
    I18n.layerFor(createI18n()),
    RailPreference.layerFor(createRailPreference()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(fetchCategoria),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));
};

const corpus: Catego = {
  a: [
    {
      id: "a-1",
      q: "Warmed question",
      ans: { a: "Right", b: "Wrong" },
      v: "a",
    },
  ],
};

describe("App prefetch", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("warms the category corpus entry on link intent", () => {
    const fetched = { count: 0 };

    return Effect.gen(function* warmsCategory() {
      const play = yield* HtmlPlay.make(App, { route: AppRoute.Home() });
      const router = yield* Router.Router;
      const prefetchFetches = () =>
        play.root
          .log()
          .filter(
            (entry): entry is MessageLog.FetchStarted =>
              entry._tag === "FetchStarted" &&
              entry.query === "LoadCategoria" &&
              entry.trigger === "prefetch"
          );

      yield* router.intent(categoryHref);

      const prefetches = prefetchFetches();

      assert.strictEqual(prefetches.length, 1);

      const [prefetch] = prefetches;

      assert.isDefined(prefetch);
      assert.include(prefetch?.logKey ?? "", "ro");

      yield* router.navigate(categoryHref);

      yield* play.expect(Locator.text("Warmed question")).toExist();
      assert.strictEqual(fetched.count, 1);

      const afterNavigation = prefetchFetches();

      assert.strictEqual(afterNavigation.length, 1);
      assert.strictEqual(afterNavigation[0]?.logKey, prefetch?.logKey);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        layer(() => {
          fetched.count += 1;
          return Effect.succeed(corpus);
        })
      )
    );
  });

  it.effect("navigates when the prefetch fails", () =>
    Effect.gen(function* survivesFailure() {
      const play = yield* HtmlPlay.make(App, { route: AppRoute.Home() });
      const router = yield* Router.Router;

      yield* router.intent(categoryHref);

      const prefetches = play.root
        .log()
        .filter(
          (entry): entry is MessageLog.FetchStarted =>
            entry._tag === "FetchStarted" &&
            entry.query === "LoadCategoria" &&
            entry.trigger === "prefetch"
        );

      assert.strictEqual(prefetches.length, 1);

      yield* router.navigate(categoryHref);

      yield* play.expect(Locator.text("Ceva nu a funcționat")).toExist();
      yield* play.expect(Locator.text("Reîncearcă")).toExist();
      assert.strictEqual(router.location().url, categoryHref);
    }).pipe(
      Effect.scoped,
      Effect.provide(layer(() => Effect.fail("The corpus query failed")))
    )
  );
});
