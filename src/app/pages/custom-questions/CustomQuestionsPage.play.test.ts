import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import {
  addCustomQuestion,
  customQuestionsSnapshot,
} from "@/lib/db/custom-questions";
import { createUserStore } from "@/lib/db/store";

import { corpusQuestionCount } from "./counts.ts";
import { CustomQuestionsPage } from "./CustomQuestionsPage.ts";

const pageLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    Router.memory({ routes: AppRoute, url: "/intrebari" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const peek = () => Locator.attr("data-slot", "category-peek");
const sheet = () => Locator.attr("data-slot", "category-sheet");

const sheetRow = (name: string) => Locator.inside(sheet(), Locator.text(name));

const categoryField = () => HtmlLocator.role("combobox", { name: "Categoria" });

const draft = (categoria: string, text: string) => ({
  categoria,
  correct: ["a"],
  q: { text: { ro: text } },
  ans: {
    a: { text: { ro: "Paris" } },
    b: { text: { ro: "Lyon" } },
  },
});

describe(CustomQuestionsPage, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect(
    "shows the selected category and its count in the mobile peek",
    () => {
      const store = createUserStore();

      return Effect.gen(function* showsPeek() {
        yield* Effect.promise(() =>
          addCustomQuestion(draft("a", "Prima întrebare"), store)
        );

        const play = yield* HtmlPlay.make(CustomQuestionsPage, {});

        yield* play.expect(peek()).toExist();
        yield* play.expect(peek()).toHaveText(/Motociclete/u);
        yield* play
          .expect(peek())
          .toHaveText(
            new RegExp(`${corpusQuestionCount("a") + 1} întrebări`, "u")
          );
        yield* play.expect(categoryField()).toBeAbsent();
      }).pipe(Effect.scoped, Effect.provide(pageLayer(store)));
    }
  );

  it.effect(
    "selects a category from the mobile sheet and updates the URL",
    () => {
      const store = createUserStore();

      return Effect.gen(function* selectsFromSheet() {
        const play = yield* HtmlPlay.make(CustomQuestionsPage, {});
        const router = yield* Router.Router;

        yield* play.click(
          Locator.inside(
            peek(),
            HtmlLocator.role("button", {
              name: "Deschide categoriile",
            })
          )
        );

        yield* play.expect(sheet()).toExist();

        yield* play.click(sheetRow("Autoturisme"));

        yield* play.expect(sheet()).toBeAbsent();
        yield* play.expect(peek()).toHaveText(/Autoturisme/u);
        assert.strictEqual(router.location().url, "/intrebari?category=b");
      }).pipe(Effect.scoped, Effect.provide(pageLayer(store)));
    }
  );

  it.effect("saves the form under the page category without a select", () => {
    const store = createUserStore();

    return Effect.gen(function* savesInPageCategory() {
      const play = yield* HtmlPlay.make(CustomQuestionsPage, {
        category: "b",
      });

      yield* play.expect(categoryField()).toBeAbsent();
      yield* play.expect(peek()).toHaveText(/Autoturisme/u);

      yield* play.type(
        HtmlLocator.role("textbox", { name: "Întrebarea" }),
        "Care este viteza maximă?"
      );
      yield* play.type(HtmlLocator.placeholder("Varianta A"), "50 km/h");
      yield* play.type(HtmlLocator.placeholder("Varianta B"), "60 km/h");
      yield* play.click(
        Locator.inside(
          HtmlLocator.role("group", { name: "Varianta A" }),
          HtmlLocator.role("button", { name: "Marchează ca răspuns corect" })
        )
      );
      yield* play.click(
        HtmlLocator.role("button", { name: "Salvează întrebarea" })
      );

      const [question] = customQuestionsSnapshot(store);

      assert.strictEqual(question?.categoria, "b");
    }).pipe(Effect.scoped, Effect.provide(pageLayer(store)));
  });
});
