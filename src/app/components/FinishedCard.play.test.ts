import { Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import type { Store } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";
import { UserData } from "@/app/services/user-data.ts";
import { progressSnapshot, recordAnswer } from "@/lib/db/progress";
import { createUserStore } from "@/lib/db/store";

import { FinishedCard } from "./FinishedCard.ts";

const layer = (store: Store) =>
  Layer.mergeAll(
    UserData.layerFor(store),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const props = {
  language: "ro" as const,
  categoria: "a",
  correct: 3,
  wrong: 1,
  total: 5,
};

const resetTrigger = () =>
  HtmlLocator.role("button", { name: "Reîncepe această categorie" });

const insideDialog = (locator: Locator.Locator) =>
  Locator.inside(HtmlLocator.role("dialog"), locator);

describe(FinishedCard, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("renders the counts, the accuracy bar and the score", () => {
    const store = createUserStore();

    return Effect.gen(function* rendersStats() {
      const play = yield* HtmlPlay.make(FinishedCard, props);

      yield* play.expect(Locator.text("✓ 3 corect", { exact: true })).toExist();
      yield* play.expect(Locator.text("✗ 1 gresit", { exact: true })).toExist();
      yield* play
        .expect(HtmlLocator.role("progressbar"))
        .toHaveAttribute("aria-valuenow", "75");
      yield* play
        .expect(Locator.text("75% — 4 din 5 răspunse", { exact: true }))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(layer(store)));
  });

  it.effect("offers another retake pass while wrong answers remain", () => {
    const store = createUserStore();

    return Effect.gen(function* offersRetake() {
      const play = yield* HtmlPlay.make(FinishedCard, props);

      yield* play.expect(Locator.text("ai terminat runda")).toExist();
      yield* play
        .expect(
          HtmlLocator.role("link", {
            name: "Revizuiește răspunsurile greșite",
          })
        )
        .toHaveAttribute("href", "/retake/a/0");
      yield* play.expect(Locator.tag("canvas")).toBeAbsent();
      yield* play.expect(resetTrigger()).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(layer(store)));
  });

  it.effect("celebrates once when no wrong answers remain", () => {
    const store = createUserStore();

    return Effect.gen(function* celebrates() {
      const play = yield* HtmlPlay.make(FinishedCard, {
        ...props,
        correct: 4,
        wrong: 0,
      });

      yield* play
        .expect(Locator.text("ai răspuns corect la toate întrebările"))
        .toExist();
      yield* play.expect(Locator.tag("canvas")).toExist();
      yield* play.expect(resetTrigger()).toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: "acasă" }))
        .toHaveAttribute("href", "/");
    }).pipe(Effect.scoped, Effect.provide(layer(store)));
  });

  it.effect("cancels and then confirms the reset dialog", () => {
    const store = createUserStore();
    recordAnswer("a-1", false, store);
    recordAnswer("b-1", false, store);

    return Effect.gen(function* resetsCategory() {
      const play = yield* HtmlPlay.make(FinishedCard, {
        ...props,
        correct: 1,
        wrong: 0,
      });

      yield* play.click(resetTrigger());
      yield* play.expect(Locator.text("Reîncepi?")).toExist();
      yield* play.expect(HtmlLocator.role("dialog")).toExist();

      yield* play.click(
        insideDialog(Locator.text("Anulează", { exact: true }))
      );
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent();
      assert.deepStrictEqual(progressSnapshot(store), {
        corecte: [],
        gresite: ["a-1", "b-1"],
      });

      yield* play.click(resetTrigger());
      yield* play.click(insideDialog(resetTrigger()));

      assert.deepStrictEqual(progressSnapshot(store), {
        corecte: [],
        gresite: ["b-1"],
      });
    }).pipe(Effect.scoped, Effect.provide(layer(store)));
  });
});
