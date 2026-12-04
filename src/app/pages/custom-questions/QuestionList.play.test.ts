import { Query } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { Categories } from "@/app/queries/Categories.ts";
import { CustomQuestions } from "@/app/queries/CustomQuestions.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import {
  addCustomQuestions,
  customQuestionsSnapshot,
} from "@/lib/db/custom-questions";
import { createUserStore } from "@/lib/db/store";
import type { CustomQuestionDraft } from "@/lib/db/types";

import { QuestionList } from "./QuestionList.ts";

const listLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer()
  ).pipe(Layer.provideMerge(TestHost.layer()));

const draft = (
  categoria: string,
  text: string,
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  categoria,
  correct: ["a"],
  q: { text: { ro: text } },
  ans: {
    a: { text: { ro: "Right" } },
    b: { text: { ro: "Wrong" } },
  },
  ...overrides,
});

const rows = () => Locator.attr("data-slot", "question-row");

describe(QuestionList, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("renders the category, text and answer count newest first", () => {
    const store = createUserStore();

    return Effect.gen(function* rendersQuestions() {
      yield* Effect.promise(() =>
        addCustomQuestions(
          [
            draft("a", "Older question", {
              id: "older",
              createdAt: 1000,
            }),
            draft("b", "Newer question", {
              id: "newer",
              createdAt: 2000,
              ans: {
                a: { text: { ro: "One" } },
                b: { text: { ro: "Two" } },
                c: { text: { ro: "Three" } },
              },
            }),
          ],
          store
        )
      );

      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.expect(Locator.text("Întrebările tale")).toExist();
      yield* play.expect(rows()).toHaveCount(2);
      yield* play.expect(Locator.text("Older question")).toExist();
      yield* play.expect(Locator.text("Newer question")).toExist();
      yield* play.expect(Locator.text("Motociclete")).toExist();
      yield* play.expect(Locator.text("Autoturisme")).toExist();
      yield* play.expect(Locator.text("2 Variante de răspuns")).toExist();
      yield* play.expect(Locator.text("3 Variante de răspuns")).toExist();

      const text = play.root.text();
      assert.ok(
        text.indexOf("Newer question") < text.indexOf("Older question")
      );
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("shows only the questions filed under the given category", () => {
    const store = createUserStore();

    return Effect.gen(function* filtersByCategory() {
      yield* Effect.promise(() =>
        addCustomQuestions(
          [
            draft("a", "Question in A", { id: "a-question" }),
            draft("b", "Question in B", { id: "b-question" }),
          ],
          store
        )
      );

      const play = yield* HtmlPlay.make(QuestionList, { category: "a" });

      yield* play.expect(Locator.text("Question in A")).toExist();
      yield* play.expect(Locator.text("Question in B")).toBeAbsent();
      yield* play.expect(rows()).toHaveCount(1);
      yield* play.expect(Locator.text("1")).toExist();
      yield* play.expect(Locator.text("Motociclete")).toExist();
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("renders the empty state when the store has none", () => {
    const store = createUserStore();

    return Effect.gen(function* rendersEmpty() {
      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.expect(Locator.text("Întrebările tale")).toExist();
      yield* play
        .expect(Locator.text("Nu ai adăugat încă nicio întrebare."))
        .toExist();
      yield* play.expect(rows()).toHaveCount(0);
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("asks for confirmation and removes the row on confirm", () => {
    const store = createUserStore();

    return Effect.gen(function* deletesQuestion() {
      yield* Effect.promise(() =>
        addCustomQuestions(
          [draft("a", "Delete me", { id: "to-delete" })],
          store
        )
      );

      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.expect(Locator.text("Delete me")).toExist();

      yield* play.click(
        HtmlLocator.role("button", { name: "Șterge întrebarea" })
      );

      const dialog = HtmlLocator.role("alertdialog", {
        name: "Șterge întrebarea?",
      });
      yield* play.expect(dialog).toExist();
      yield* play.expect(dialog).toHaveAttribute("aria-describedby", /./u);
      yield* play.expect(rows()).toHaveCount(1);
      assert.strictEqual(customQuestionsSnapshot(store).length, 1);

      yield* play.click(
        Locator.inside(
          dialog,
          HtmlLocator.role("button", { name: "Șterge întrebarea" })
        )
      );

      yield* play.expect(rows()).toHaveCount(0);
      yield* play
        .expect(Locator.text("Nu ai adăugat încă nicio întrebare."))
        .toExist();
      assert.deepStrictEqual(customQuestionsSnapshot(store), []);
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("keeps the row when the confirmation is cancelled", () => {
    const store = createUserStore();

    return Effect.gen(function* cancelsDelete() {
      yield* Effect.promise(() =>
        addCustomQuestions([draft("a", "Keep me", { id: "to-keep" })], store)
      );

      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.click(
        HtmlLocator.role("button", { name: "Șterge întrebarea" })
      );

      const dialog = HtmlLocator.role("alertdialog");
      yield* play.expect(dialog).toExist();
      yield* play
        .expect(
          Locator.inside(
            dialog,
            HtmlLocator.role("button", { name: "Anulează" })
          )
        )
        .toHaveAttribute("autofocus", "");

      yield* play.click(Locator.attr("data-dialog-backdrop"));
      yield* play.expect(dialog).toExist();
      yield* play.expect(rows()).toHaveCount(1);
      assert.strictEqual(customQuestionsSnapshot(store).length, 1);

      yield* play.click(
        Locator.inside(dialog, HtmlLocator.role("button", { name: "Anulează" }))
      );

      yield* play.expect(dialog).toBeAbsent();
      yield* play.expect(rows()).toHaveCount(1);
      assert.strictEqual(customQuestionsSnapshot(store).length, 1);
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("emits the question id when edit is pressed", () => {
    const store = createUserStore();

    return Effect.gen(function* editsQuestion() {
      yield* Effect.promise(() =>
        addCustomQuestions([draft("a", "Edit me", { id: "to-edit" })], store)
      );

      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.click(
        HtmlLocator.role("button", { name: "Editează întrebarea" })
      );

      assert.deepStrictEqual(play.root.emitted.at(-1), {
        _tag: "RequestedEdit",
        id: "to-edit",
      });
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  describe("question image", () => {
    const mediaUrl = "blob:question-thumbnail";

    const mediaLayer = (store: MergeableStore) =>
      Layer.mergeAll(
        I18n.layerFor(createI18n()),
        Layer.effect(
          UserData,
          Effect.gen(function* overridesMediaUrl() {
            const service = yield* UserData;
            return {
              ...service,
              mediaUrl: () => Stream.succeed(mediaUrl),
            };
          })
        ).pipe(Layer.provide(UserData.layerFor(store))),
        CustomQuestions.layerFor(store),
        Categories.layerFor(store),
        Query.layer()
      ).pipe(Layer.provideMerge(TestHost.layer()));

    it.effect("renders the thumbnail from the media stream", () => {
      const store = createUserStore();
      const blob = new Blob([Uint8Array.from([137, 80, 78, 71])], {
        type: "image/png",
      });

      return Effect.gen(function* rendersThumbnail() {
        yield* Effect.promise(() =>
          addCustomQuestions(
            [
              draft("a", "With image", {
                id: "with-image",
                q: { text: { ro: "With image" }, image: blob },
              }),
            ],
            store
          )
        );

        const play = yield* HtmlPlay.make(QuestionList, {});

        yield* play.expect(Locator.text("With image")).toExist();
        yield* play
          .expect(Locator.attr("src", mediaUrl))
          .toHaveAttribute("alt", "");
      }).pipe(Effect.scoped, Effect.provide(mediaLayer(store)));
    });
  });
});
