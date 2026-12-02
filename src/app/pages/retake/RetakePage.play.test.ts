import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { AppRoute } from "@/app/routes.ts";
import type { QuestionLocation } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { progressSnapshot, recordAnswer } from "@/lib/db/progress";
import { createUserStore } from "@/lib/db/store";
import type { Category, Catego } from "@/lib/quiz-types";

import { RetakePage } from "./RetakePage.ts";

const retakeLayer = (store: MergeableStore, corpus: Catego) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(corpus)),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const pendingLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.never),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const question = (id: string, text: string): Category => ({
  id,
  q: text,
  ans: { a: `Right ${id}`, b: `Wrong ${id}` },
  v: "a",
});

const threeQuestions: Catego = {
  a: [
    question("a-1", "First question"),
    question("a-2", "Second question"),
    question("a-3", "Third question"),
  ],
};

const questionAt = (categoria: string, nr: number) =>
  ({ _tag: "Question", categoria, nr }) as const satisfies QuestionLocation;

const check = () =>
  HtmlLocator.role("button", { name: "Verifică răspunsurile" });

describe(RetakePage, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("lists only the wrong answers in the corpus order", () => {
    const store = createUserStore();
    recordAnswer("a-1", false, store);
    recordAnswer("a-2", true, store);
    recordAnswer("a-3", false, store);

    return Effect.gen(function* listsWrongAnswers() {
      const first = yield* HtmlPlay.make(RetakePage, {
        location: questionAt("a", 0),
      });
      yield* first.expect(Locator.text("First question")).toExist();
      yield* first.expect(Locator.text("Second question")).toBeAbsent();

      const second = yield* HtmlPlay.make(RetakePage, {
        location: questionAt("a", 1),
      });
      yield* second.expect(Locator.text("Third question")).toExist();
      yield* second.expect(Locator.text("Second question")).toBeAbsent();

      const past = yield* HtmlPlay.make(RetakePage, {
        location: questionAt("a", 2),
      });
      yield* past.expect(Locator.text("Third question")).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(retakeLayer(store, threeQuestions)));
  });

  it.effect("shows the all-clear card when the only answer was correct", () => {
    const store = createUserStore();
    recordAnswer("a-1", true, store);

    return Effect.gen(function* allClear() {
      const play = yield* HtmlPlay.make(RetakePage, {
        location: questionAt("a", 0),
      });

      yield* play.expect(Locator.text("First question")).toBeAbsent();
      yield* play
        .expect(Locator.text("Minunat, ai răspuns corect la toate întrebările"))
        .toExist();
    }).pipe(
      Effect.scoped,
      Effect.provide(
        retakeLayer(store, { a: [question("a-1", "First question")] })
      )
    );
  });

  it.effect("offers another pass when wrong answers remain", () => {
    const store = createUserStore();
    recordAnswer("a-1", false, store);
    recordAnswer("a-3", false, store);

    return Effect.gen(function* offersAnotherPass() {
      const play = yield* HtmlPlay.make(RetakePage, {
        location: questionAt("a", 2),
      });

      yield* play.expect(Locator.text("ai terminat runda")).toExist();
      yield* play.expect(Locator.text("✗ 2 gresit", { exact: true })).toExist();
      yield* play
        .expect(Locator.text("0% — 2 din 3 răspunse", { exact: true }))
        .toExist();
      yield* play
        .expect(
          HtmlLocator.role("link", {
            name: "Revizuiește răspunsurile greșite",
          })
        )
        .toHaveAttribute("href", "/retake/a/0");
    }).pipe(Effect.scoped, Effect.provide(retakeLayer(store, threeQuestions)));
  });

  it.effect(
    "shows the finished card once the last wrong answer is cleared",
    () => {
      const store = createUserStore();
      recordAnswer("a-1", false, store);
      recordAnswer("a-2", true, store);

      return Effect.gen(function* clearsTheLastWrongAnswer() {
        const play = yield* HtmlPlay.make(RetakePage, {
          location: questionAt("a", 0),
        });

        yield* play.expect(Locator.text("First question")).toExist();

        yield* play.click(HtmlLocator.role("button", { name: /Right a-1/u }));
        yield* play.click(check());

        yield* play
          .expect(Locator.text("ai răspuns corect la toate întrebările"))
          .toExist();
        yield* play
          .expect(Locator.text("✓ 2 corect", { exact: true }))
          .toExist();
        yield* play
          .expect(Locator.text("✗ 0 gresit", { exact: true }))
          .toExist();
        yield* play
          .expect(Locator.text("100% — 2 din 3 răspunse", { exact: true }))
          .toExist();

        assert.deepStrictEqual(progressSnapshot(store), {
          corecte: ["a-1", "a-2"],
          gresite: [],
        });
      }).pipe(
        Effect.scoped,
        Effect.provide(retakeLayer(store, threeQuestions))
      );
    }
  );

  it.effect(
    "renders the finished card when no wrong answer is recorded",
    () => {
      const store = createUserStore();

      return Effect.gen(function* rendersEmptyRetake() {
        const play = yield* HtmlPlay.make(RetakePage, {
          location: questionAt("a", 0),
        });

        yield* play
          .expect(Locator.text("ai răspuns corect la toate întrebările"))
          .toExist();
        yield* play.expect(check()).toBeAbsent();
      }).pipe(
        Effect.scoped,
        Effect.provide(retakeLayer(store, threeQuestions))
      );
    }
  );

  it.effect("renders a deliberate message for an invalid category", () => {
    const store = createUserStore();

    return Effect.gen(function* rejectsCategory() {
      const play = yield* HtmlPlay.make(RetakePage, {
        location: { _tag: "InvalidCategory", categoria: "zzz" },
      });

      yield* play.expect(Locator.text("Ceva nu a funcționat")).toExist();
      yield* play.expect(Locator.text("categoria: zzz")).toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: "acasă" }))
        .toHaveAttribute("href", "/");
    }).pipe(Effect.scoped, Effect.provide(pendingLayer(store)));
  });

  it.effect("renders a deliberate message for an invalid number", () => {
    const store = createUserStore();

    return Effect.gen(function* rejectsNumber() {
      const play = yield* HtmlPlay.make(RetakePage, {
        location: { _tag: "InvalidNumber", nr: "abc" },
      });

      yield* play.expect(Locator.text("Ceva nu a funcționat")).toExist();
      yield* play.expect(Locator.text("întrebarea: abc")).toExist();
    }).pipe(Effect.scoped, Effect.provide(pendingLayer(store)));
  });
});
