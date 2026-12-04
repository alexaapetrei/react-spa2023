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
import { addCategory } from "@/lib/db/category-write";
import { hideCategory } from "@/lib/db/hidden-categories";
import { createUserStore } from "@/lib/db/store.ts";
import type { Catego } from "@/lib/quiz-types";

import { QuestionRun } from "./QuestionRun.ts";

const corpus: Catego = {
  a: [
    {
      id: "a-1",
      q: "First question",
      ans: { a: "Right one", b: "Wrong one" },
      v: "a",
    },
  ],
};

const layer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(corpus)),
    Router.memory({ routes: AppRoute, url: "/categoria/a/0" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

describe("QuestionRun hidden category", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect(
    "shows the removed card instead of the quiz or the empty state",
    () => {
      const store = createUserStore();
      hideCategory("a", store);

      return Effect.gen(function* showsRemovedCard() {
        const play = yield* HtmlPlay.make(QuestionRun, {
          kind: "quiz",
          location: { _tag: "Question", categoria: "a", nr: 0 },
        });

        yield* play
          .expect(
            Locator.text("Această categorie a fost eliminată din seturile tale")
          )
          .toExist();
        yield* play
          .expect(Locator.text("Nu ai adăugat încă nicio întrebare."))
          .toBeAbsent();
        yield* play
          .expect(HtmlLocator.role("button", { name: "Verifică răspunsurile" }))
          .toBeAbsent();
      }).pipe(Effect.scoped, Effect.provide(layer(store)));
    }
  );

  it.effect("restores the category from the removed card", () => {
    const store = createUserStore();
    hideCategory("a", store);

    return Effect.gen(function* restoresFromCard() {
      const play = yield* HtmlPlay.make(QuestionRun, {
        kind: "quiz",
        location: { _tag: "Question", categoria: "a", nr: 0 },
      });

      yield* play.click(HtmlLocator.role("button", { name: "Readu" }));

      yield* play.expect(Locator.text("First question")).toExist();
      yield* play
        .expect(
          Locator.text("Această categorie a fost eliminată din seturile tale")
        )
        .toBeAbsent();
      assert.isFalse(store.hasRow("hiddenCategories", "a"));
    }).pipe(Effect.scoped, Effect.provide(layer(store)));
  });

  it.effect("links an empty custom category to adding a question", () => {
    const store = createUserStore();
    addCategory({ ro: "Goală" }, store, { id: "emptycat" });

    return Effect.gen(function* linksToQuestionForm() {
      const play = yield* HtmlPlay.make(QuestionRun, {
        kind: "quiz",
        location: { _tag: "Question", categoria: "emptycat", nr: 0 },
      });

      yield* play.expect(Locator.text("Goală")).toExist();
      yield* play.expect(Locator.text("Nicio întrebare încă")).toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: "Adaugă o întrebare" }))
        .toHaveAttribute("href", "/intrebari?category=emptycat");
    }).pipe(Effect.scoped, Effect.provide(layer(store)));
  });

  it.effect(
    "links a retake with nothing to retake to adding a question",
    () => {
      const store = createUserStore();
      addCategory({ ro: "Goală" }, store, { id: "emptycat" });

      return Effect.gen(function* linksEmptyRetake() {
        const play = yield* HtmlPlay.make(QuestionRun, {
          kind: "retake",
          location: { _tag: "Question", categoria: "emptycat", nr: 0 },
        });

        yield* play
          .expect(Locator.text("Nu ai nimic de recapitulat încă."))
          .toExist();
        yield* play
          .expect(HtmlLocator.role("link", { name: "Adaugă o întrebare" }))
          .toHaveAttribute("href", "/intrebari?category=emptycat");
      }).pipe(Effect.scoped, Effect.provide(layer(store)));
    }
  );

  it.effect("links an unresolved category back to sets", () => {
    const store = createUserStore();

    return Effect.gen(function* linksBackToSets() {
      const play = yield* HtmlPlay.make(QuestionRun, {
        kind: "quiz",
        location: { _tag: "Question", categoria: "zz", nr: 0 },
      });

      yield* play.expect(Locator.text("Categoria nu a fost găsită")).toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: "Seturi" }))
        .toHaveAttribute("href", "/sets");
    }).pipe(Effect.scoped, Effect.provide(layer(store)));
  });
});
