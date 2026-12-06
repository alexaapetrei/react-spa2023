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
import { CATEGORY_IDS } from "@/lib/categories";
import { categoriesSnapshot } from "@/lib/db/categories";
import {
  addCustomQuestions,
  customQuestionsSnapshot,
} from "@/lib/db/custom-questions";
import { hideCategory } from "@/lib/db/hidden-categories";
import { recordAnswer } from "@/lib/db/progress";
import { createUserStore } from "@/lib/db/store.ts";
import type { CustomQuestionDraft } from "@/lib/db/types";
import type { Category, Catego } from "@/lib/quiz-types";

import { SetsPage } from "./SetsPage.ts";

const category = (id: string): Category => ({
  id,
  q: `Question ${id}`,
  ans: { a: "Answer A", b: "Answer B" },
  v: "a",
});

const customDraft = (categoria: string, text: string): CustomQuestionDraft => ({
  categoria,
  correct: ["a"],
  q: { text: { ro: text } },
  ans: {
    a: { text: { ro: "Answer A" } },
    b: { text: { ro: "Answer B" } },
  },
});

const makeLayer = (store: MergeableStore, questions: Catego) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(questions)),
    Router.memory({ routes: AppRoute, url: "/sets" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const makeFailingLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.fail("The corpus query failed")),
    Router.memory({ routes: AppRoute, url: "/sets" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const cardAt = (href: string) => Locator.attr("href", href);

describe(SetsPage, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("renders one card per registry category", () => {
    const questions: Catego = {
      a: [category("a-1"), category("a-2")],
      b: [category("b-1")],
      c: [category("c-1"), category("c-2"), category("c-3")],
    };

    return Effect.gen(function* rendersCategories() {
      const play = yield* HtmlPlay.make(SetsPage, {});

      yield* play.expect(Locator.attr("data-slot", "card")).toHaveCount(8);

      yield* play
        .expect(
          Locator.inside(
            cardAt("/categoria/a/0"),
            Locator.attr("data-slot", "card-title")
          )
        )
        .toHaveText("Motociclete");
      yield* play
        .expect(
          Locator.inside(
            cardAt("/categoria/b/0"),
            Locator.attr("data-slot", "card-title")
          )
        )
        .toHaveText("Autoturisme");
      yield* play
        .expect(
          Locator.inside(
            cardAt("/categoria/c/0"),
            Locator.attr("data-slot", "card-title")
          )
        )
        .toHaveText("Camioane");
    }).pipe(
      Effect.scoped,
      Effect.provide(makeLayer(createUserStore(), questions))
    );
  });

  it.effect("shows the answered counts and counts custom questions", () => {
    const store = createUserStore();
    recordAnswer("a-1", true, store);
    recordAnswer("a-2", false, store);

    return Effect.gen(function* countsProgressAndCustom() {
      yield* Effect.promise(
        async () =>
          await addCustomQuestions(
            [customDraft("a", "Custom one"), customDraft("a", "Custom two")],
            store
          )
      );

      const play = yield* HtmlPlay.make(SetsPage, {});
      const card = cardAt("/categoria/a/2");

      yield* play
        .expect(Locator.inside(card, Locator.className("text-green-600")))
        .toHaveText("1");
      yield* play
        .expect(Locator.inside(card, Locator.className("text-red-600")))
        .toHaveText("1");
      yield* play
        .expect(Locator.inside(card, HtmlLocator.role("progressbar")))
        .toHaveAttribute("aria-valuenow", "50");
    }).pipe(
      Effect.scoped,
      Effect.provide(
        makeLayer(store, { a: [category("a-1"), category("a-2")] })
      )
    );
  });

  it.effect("removes a built-in from the grid after confirmation", () => {
    const store = createUserStore();
    recordAnswer("a-1", true, store);

    return Effect.gen(function* removesBuiltIn() {
      yield* Effect.promise(
        async () =>
          await addCustomQuestions([customDraft("a", "Custom one")], store)
      );

      const play = yield* HtmlPlay.make(SetsPage, {});
      const card = Locator.attr("data-category", "a");
      const actions = Locator.inside(
        card,
        HtmlLocator.role("button", { name: "Acțiuni set" })
      );
      const removeItem = Locator.inside(
        card,
        HtmlLocator.role("menuitem", { name: "Elimină din seturi" })
      );
      const dialog = HtmlLocator.role("alertdialog", {
        name: "Elimini din seturi?",
      });

      yield* play.expect(card).toExist();
      yield* play.click(actions);
      yield* play.expect(removeItem).toExist();
      yield* play.click(removeItem);

      yield* play.expect(dialog).toExist();
      yield* play.expect(dialog).toHaveText(/Motociclete/u);
      yield* play.expect(dialog).toHaveText(/Nimic nu este șters/u);
      yield* play.expect(dialog).toHaveText(/1/u);

      yield* play.click(
        Locator.inside(dialog, HtmlLocator.role("button", { name: "Anulează" }))
      );
      yield* play.expect(dialog).toBeAbsent();
      yield* play.expect(card).toExist();
      assert.isFalse(store.hasRow("hiddenCategories", "a"));

      yield* play.click(actions);
      yield* play.click(removeItem);
      yield* play.click(
        Locator.inside(
          dialog,
          HtmlLocator.role("button", { name: "Elimină din seturi" })
        )
      );

      yield* play.expect(card).toBeAbsent();
      yield* play.expect(Locator.attr("data-slot", "card")).toHaveCount(7);
      assert.isTrue(store.hasRow("hiddenCategories", "a"));
      assert.strictEqual(customQuestionsSnapshot(store).length, 1);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        makeLayer(store, { a: [category("a-1"), category("a-2")] })
      )
    );
  });

  it.effect("creates a category from the add tile", () => {
    const store = createUserStore();

    return Effect.gen(function* createsCategory() {
      const play = yield* HtmlPlay.make(SetsPage, {});

      yield* play.click(
        HtmlLocator.role("button", { name: /Categorie nouă/u })
      );
      yield* play.expect(HtmlLocator.role("dialog")).toExist();

      yield* play.type(
        Locator.inside(
          HtmlLocator.role("dialog"),
          HtmlLocator.role("textbox", { name: "Nume" })
        ),
        "Setul meu"
      );
      yield* play.click(
        HtmlLocator.role("button", { name: "Adaugă categoria" })
      );

      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent();
      yield* play
        .expect(
          Locator.inside(
            Locator.attr("data-slot", "set-card"),
            Locator.text("Setul meu")
          )
        )
        .toExist();
      assert.isTrue(
        categoriesSnapshot(store).some(
          (entry) => entry.labels.ro === "Setul meu"
        )
      );
    }).pipe(Effect.scoped, Effect.provide(makeLayer(store, {})));
  });

  it.effect("renders a category with no questions as its empty state", () => {
    const questions: Catego = { a: [], b: [category("b-1")] };

    return Effect.gen(function* rendersEmptyCategory() {
      const play = yield* HtmlPlay.make(SetsPage, {});
      const card = cardAt("/categoria/a/0");

      yield* play
        .expect(Locator.inside(card, Locator.attr("data-slot", "card")))
        .toHaveAttribute("data-empty", "true");
      yield* play
        .expect(Locator.inside(card, HtmlLocator.role("progressbar")))
        .toHaveAttribute("aria-valuenow", "0");
      yield* play
        .expect(Locator.inside(card, Locator.className("text-green-600")))
        .toHaveText("0");
      yield* play
        .expect(Locator.inside(card, Locator.className("text-red-600")))
        .toHaveText("0");
    }).pipe(
      Effect.scoped,
      Effect.provide(makeLayer(createUserStore(), questions))
    );
  });

  it.effect("renders the error state when the corpus query fails", () =>
    Effect.gen(function* rendersQueryFailure() {
      const play = yield* HtmlPlay.make(SetsPage, {});

      yield* play.expect(Locator.text("Ceva nu a funcționat")).toExist();
      yield* play
        .expect(Locator.text("Reîncearcă sau întoarce-te acasă."))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(makeFailingLayer(createUserStore())))
  );

  it.effect("offers My Questions when every category is hidden", () => {
    const store = createUserStore();
    for (const id of CATEGORY_IDS) {
      hideCategory(id, store);
    }

    return Effect.gen(function* offersCallToAction() {
      const play = yield* HtmlPlay.make(SetsPage, {});

      yield* play
        .expect(Locator.text("Adaugă propriile categorii și întrebări"))
        .toExist();
      yield* play.expect(Locator.attr("data-slot", "card")).toHaveCount(1);
      yield* play
        .expect(
          HtmlLocator.role("link", { name: "Mergi la Întrebări proprii" })
        )
        .toHaveAttribute("href", "/intrebari");
    }).pipe(
      Effect.scoped,
      Effect.provide(makeLayer(store, { a: [category("a-1")] }))
    );
  });
});
