import { Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";

import { HomePage } from "./HomePage.ts";

const makeLayer = () =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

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
            "Învață teoria pentru permis prin seturi de exerciții. Alege o categorie, răspunde în ritmul tău și revino la întrebările pe care vrei să le aprofundezi."
          )
        )
        .toExist();
      yield* play
        .expect(Locator.text("Eu sunt sigur că poți. Incepe un test!"))
        .toExist();

      yield* play
        .expect(HtmlLocator.role("link", { name: "Seturi" }))
        .toHaveAttribute("href", "/sets");
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );
});
