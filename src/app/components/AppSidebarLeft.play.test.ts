import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { createUserStore } from "@/lib/db/store.ts";

import { AppSidebarLeft } from "./AppSidebarLeft.ts";

const makeLayer = () => {
  const store = createUserStore();
  return Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));
};

const props = {
  language: "ro" as const,
  resolvedTheme: "light" as const,
  collapsed: false,
  mobileOpen: false,
  mobileOffset: null,
  settling: false,
  routeTag: "Home",
};

describe(AppSidebarLeft, () => {
  it.effect("asks the parent for a language and a theme", () =>
    Effect.gen(function* changesPreferences() {
      const play = yield* HtmlPlay.make(AppSidebarLeft, props);

      yield* play.expect(Locator.text("UrsSur")).toExist();
      yield* play.expect(Locator.text("Chestionare auto")).toExist();

      yield* play.change(HtmlLocator.role("combobox"), "en");

      assert.deepStrictEqual(play.root.emitted.at(-1), {
        _tag: "RequestedLanguage",
        language: "en",
      });

      yield* play.click(HtmlLocator.role("button", { name: "Întunecat" }));

      assert.deepStrictEqual(play.root.emitted.at(-1), {
        _tag: "RequestedTheme",
        theme: "dark",
      });
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("opens and closes the share dialog", () =>
    Effect.gen(function* sharesTheApp() {
      const play = yield* HtmlPlay.make(AppSidebarLeft, props);

      yield* play.click(HtmlLocator.role("button", { name: "Distribuie" }));
      yield* play.expect(HtmlLocator.role("dialog")).toExist();
      yield* play.expect(Locator.text("WhatsApp")).toExist();
      yield* play.expect(Locator.text("Twitter")).toExist();

      yield* play.click(HtmlLocator.role("button", { name: "Anulează" }));
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("asks for confirmation before restarting", () =>
    Effect.gen(function* restartsProgress() {
      const play = yield* HtmlPlay.make(AppSidebarLeft, props);

      yield* play.click(HtmlLocator.role("button", { name: "restartează" }));
      yield* play.expect(Locator.text("Resetați progresul?")).toExist();
      yield* play.expect(HtmlLocator.role("alertdialog")).toExist();
      yield* play
        .expect(
          Locator.inside(
            HtmlLocator.role("alertdialog"),
            Locator.text("Anulează", { exact: true })
          )
        )
        .toHaveAttribute("autofocus", "");

      yield* play.click(Locator.text("Anulează"));
      yield* play.expect(HtmlLocator.role("alertdialog")).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );
});
