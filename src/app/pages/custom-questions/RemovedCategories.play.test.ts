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
import { addCustomQuestions } from "@/lib/db/custom-questions";
import { hideCategory } from "@/lib/db/hidden-categories";
import { recordAnswer } from "@/lib/db/progress";
import { createUserStore } from "@/lib/db/store.ts";
import type { CustomQuestionDraft } from "@/lib/db/types";
import type { Category, Catego } from "@/lib/quiz-types";

import { SetsPage } from "../SetsPage.ts";
import { RemovedCategories } from "./CustomQuestionsPage.ts";

const category = (id: string): Category => ({
  id,
  q: `Question ${id}`,
  ans: { a: "Answer A", b: "Answer B" },
  v: "a",
});

const corpus: Catego = {
  a: [category("a-1"), category("a-2")],
  b: [category("b-1")],
};

const draft = (categoria: string, text: string): CustomQuestionDraft => ({
  categoria,
  correct: ["a"],
  q: { text: { ro: text } },
  ans: {
    a: { text: { ro: "Answer A" } },
    b: { text: { ro: "Answer B" } },
  },
});

const layer = (store: MergeableStore, questions: Catego) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(questions)),
    Router.memory({ routes: AppRoute, url: "/intrebari" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const removedSection = () => Locator.attr("data-slot", "removed-categories");
const removedRow = (id: string) => Locator.attr("data-removed-category", id);
const card = (id: string) => Locator.attr("data-category", id);

describe(RemovedCategories, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("renders nothing when no built-in is hidden", () => {
    const store = createUserStore();

    return Effect.gen(function* rendersNothing() {
      const play = yield* HtmlPlay.make(RemovedCategories, {});

      yield* play.expect(removedSection()).toHaveCount(0);
    }).pipe(Effect.scoped, Effect.provide(layer(store, corpus)));
  });

  it.effect("restores one hidden built-in at a time", () => {
    const store = createUserStore();
    hideCategory("a", store);
    hideCategory("b", store);

    return Effect.gen(function* restoresOne() {
      const play = yield* HtmlPlay.make(RemovedCategories, {});

      yield* play.expect(Locator.text("Categorii eliminate")).toExist();
      yield* play.expect(removedRow("a")).toHaveText(/Motociclete/u);
      yield* play.expect(removedRow("b")).toHaveText(/Autoturisme/u);

      yield* play.click(
        Locator.inside(
          removedRow("a"),
          HtmlLocator.role("button", { name: "Readu" })
        )
      );

      yield* play.expect(removedRow("a")).toBeAbsent();
      yield* play.expect(removedRow("b")).toExist();
      assert.isFalse(store.hasRow("hiddenCategories", "a"));
      assert.isTrue(store.hasRow("hiddenCategories", "b"));
    }).pipe(Effect.scoped, Effect.provide(layer(store, corpus)));
  });

  it.effect(
    "puts a restored card back with its old counts and progress",
    () => {
      const store = createUserStore();
      hideCategory("a", store);
      recordAnswer("a-1", true, store);

      return Effect.gen(function* restoresCounts() {
        yield* Effect.promise(
          async () =>
            await addCustomQuestions([draft("a", "Custom one")], store)
        );

        const removed = yield* HtmlPlay.make(RemovedCategories, {});
        yield* removed.click(
          Locator.inside(
            removedRow("a"),
            HtmlLocator.role("button", { name: "Readu" })
          )
        );
        yield* removed.expect(removedSection()).toHaveCount(0);

        const sets = yield* HtmlPlay.make(SetsPage, {});
        const restored = card("a");

        yield* sets.expect(restored).toExist();
        yield* sets.expect(removedRow("a")).toHaveCount(0);
        yield* sets
          .expect(Locator.inside(restored, Locator.tag("a")))
          .toHaveAttribute("href", "/categoria/a/1");
        yield* sets
          .expect(Locator.inside(restored, Locator.className("text-green-600")))
          .toHaveText("1");
      }).pipe(Effect.scoped, Effect.provide(layer(store, corpus)));
    }
  );
});
