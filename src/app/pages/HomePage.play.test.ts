import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { ThemeService, createTheme } from "@/app/services/theme.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { createUserStore } from "@/lib/db/store.ts";

import { HomePage } from "./HomePage.ts";

const makeLayer = () => {
  const store = createUserStore();
  return Layer.mergeAll(
    I18n.layerFor(createI18n()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));
};

describe(HomePage, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("renders the welcome copy and links to the sets", () =>
    Effect.gen(function* welcomesTheVisitor() {
      const play = yield* HtmlPlay.make(HomePage, {});

      yield* play.expect(Locator.text("Bun venit la UrsSur")).toExist();
      yield* play
        .expect(
          Locator.text(
            "Creează-ți propriile chestionare pe orice temă și exersează pentru examene. Include seturi pentru permisul auto românesc și un test de business."
          )
        )
        .toExist();
      yield* play
        .expect(Locator.text("Mult succes în aventura ta de învățare!"))
        .toExist();
      yield* play.expect(Locator.text("Disponibil în patru limbi.")).toExist();

      yield* play
        .expect(HtmlLocator.role("link", { name: "Seturi" }))
        .toHaveAttribute("href", "/sets");
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("renders the share links inline", () =>
    Effect.gen(function* sharesTheApp() {
      const play = yield* HtmlPlay.make(HomePage, {});

      yield* play
        .expect(HtmlLocator.role("link", { name: "WhatsApp" }))
        .toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: "Twitter" }))
        .toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: "Facebook" }))
        .toHaveAttribute("target", "_blank");
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("renders the import and export controls inline", () =>
    Effect.gen(function* transfersData() {
      const play = yield* HtmlPlay.make(HomePage, {});

      yield* play
        .expect(HtmlLocator.role("button", { name: /Exportă tot/u }))
        .toExist();
      yield* play
        .expect(Locator.attr("accept", ".zip,application/zip"))
        .toExist();
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("asks for confirmation before restarting", () =>
    Effect.gen(function* restartsProgress() {
      const play = yield* HtmlPlay.make(HomePage, {});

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
