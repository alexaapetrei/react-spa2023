import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import {
  addCustomQuestion,
  customQuestionsSnapshot,
} from "@/lib/db/custom-questions";
import { createUserStore } from "@/lib/db/store";

import { CustomQuestionsPage } from "./CustomQuestionsPage.ts";

const pageLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    LoadCategoria.toLayer(() => Effect.succeed({})),
    Query.layer(),
    Router.memory({ routes: AppRoute, url: "/intrebari" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const categoryField = () => HtmlLocator.role("combobox", { name: "Categoria" });

const formPanel = () => Locator.attr("id", "custom-questions-form");

const savedPanel = () => Locator.attr("id", "custom-questions-saved");

const transferPanel = () => Locator.attr("id", "custom-questions-transfer");

const newTab = () => HtmlLocator.role("tab", { name: "Întrebare nouă" });

const savedTab = () => HtmlLocator.role("tab", { name: "Întrebările tale" });

const transferTab = () => HtmlLocator.role("tab", { name: "Import / Export" });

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

  it.effect("saves the form under the page category without a select", () => {
    const store = createUserStore();

    return Effect.gen(function* savesInPageCategory() {
      const play = yield* HtmlPlay.make(CustomQuestionsPage, {
        category: "b",
      });

      yield* play.expect(categoryField()).toBeAbsent();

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

  it.effect("opens the form in edit mode from the saved list", () => {
    const store = createUserStore();

    return Effect.gen(function* editsFromList() {
      yield* Effect.promise(() =>
        addCustomQuestion(draft("a", "Prima întrebare"), store)
      );

      const play = yield* HtmlPlay.make(CustomQuestionsPage, {});

      yield* play.click(savedTab());
      yield* play.click(
        Locator.inside(
          Locator.attr("data-slot", "question-row"),
          HtmlLocator.role("button", { name: "Editează întrebarea" })
        )
      );

      yield* play.expect(formPanel()).toHaveAttribute("hidden", false);
      yield* play
        .expect(HtmlLocator.role("button", { name: "Actualizează întrebarea" }))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(pageLayer(store)));
  });

  it.effect("switches between the form and the questions", () => {
    const store = createUserStore();

    return Effect.gen(function* switchesTabs() {
      const play = yield* HtmlPlay.make(CustomQuestionsPage, {});

      yield* play.expect(formPanel()).toHaveAttribute("hidden", false);
      yield* play.expect(savedPanel()).toHaveAttribute("hidden");

      yield* play.click(savedTab());

      yield* play.expect(formPanel()).toHaveAttribute("hidden");
      yield* play.expect(savedPanel()).toHaveAttribute("hidden", false);

      yield* play.click(newTab());

      yield* play.expect(formPanel()).toHaveAttribute("hidden", false);
      yield* play.expect(savedPanel()).toHaveAttribute("hidden");
    }).pipe(Effect.scoped, Effect.provide(pageLayer(store)));
  });

  it.effect("puts import and export in their own tab", () => {
    const store = createUserStore();

    return Effect.gen(function* transfersFromTab() {
      const play = yield* HtmlPlay.make(CustomQuestionsPage, {});

      yield* play.expect(transferPanel()).toHaveAttribute("hidden");

      yield* play.click(transferTab());

      yield* play.expect(formPanel()).toHaveAttribute("hidden");
      yield* play.expect(savedPanel()).toHaveAttribute("hidden");
      yield* play.expect(transferPanel()).toHaveAttribute("hidden", false);
      yield* play
        .expect(HtmlLocator.role("button", { name: /Exportă/u }))
        .toExist();
      yield* play
        .expect(Locator.attr("accept", ".zip,application/zip"))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(pageLayer(store)));
  });
});
