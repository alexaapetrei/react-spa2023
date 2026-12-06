import { Query } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";
import { TestClock } from "effect/testing";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { StoredMediaImageReveal } from "@/app/components/StoredMediaImage.ts";
import { Categories } from "@/app/queries/Categories.ts";
import { CustomQuestions } from "@/app/queries/CustomQuestions.ts";
import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { QuestionEdits } from "@/app/queries/QuestionEdits.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import {
  addCustomQuestions,
  customQuestionsSnapshot,
} from "@/lib/db/custom-questions";
import {
  saveQuestionEdit,
  questionEditsSnapshot,
} from "@/lib/db/question-edits";
import { createUserStore } from "@/lib/db/store";
import type { CustomQuestionDraft } from "@/lib/db/types";
import type { Catego } from "@/lib/quiz-types";

import { QuestionList } from "./QuestionList.ts";

const listLayer = (store: MergeableStore, corpus: Catego = {}) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    LoadCategoria.toLayer(() => Effect.succeed(corpus)),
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

const builtInRow = () => Locator.attr("data-slot", "built-in-question-row");

const filterField = () =>
  HtmlLocator.role("searchbox", { name: "Caută întrebări" });

describe(QuestionList, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("renders the category, text and answer count newest first", () => {
    const store = createUserStore();

    return Effect.gen(function* rendersQuestions() {
      yield* Effect.promise(
        async () =>
          await addCustomQuestions(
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

      yield* play.expect(rows()).toHaveCount(2);
      yield* play.expect(Locator.text("Older question")).toExist();
      yield* play.expect(Locator.text("Newer question")).toExist();
      yield* play.expect(Locator.text("Motociclete")).toExist();
      yield* play.expect(Locator.text("Autoturisme")).toExist();
      yield* play.expect(Locator.text("Right")).toHaveCount(1);
      yield* play.expect(Locator.text("Wrong")).toHaveCount(1);
      yield* play.expect(Locator.text("One")).toHaveCount(1);
      yield* play.expect(Locator.className("text-green-600")).toHaveCount(2);

      const text = play.root.text();
      assert.ok(
        text.indexOf("Newer question") < text.indexOf("Older question")
      );
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("shows only the questions filed under the given category", () => {
    const store = createUserStore();

    return Effect.gen(function* filtersByCategory() {
      yield* Effect.promise(
        async () =>
          await addCustomQuestions(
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
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("renders the empty state when the store has none", () => {
    const store = createUserStore();

    return Effect.gen(function* rendersEmpty() {
      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.expect(Locator.text("Nicio întrebare încă")).toExist();
      yield* play.expect(rows()).toHaveCount(0);
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("deletes a question and brings it back with undo", () => {
    const store = createUserStore();

    return Effect.gen(function* undoesDelete() {
      yield* Effect.promise(
        async () =>
          await addCustomQuestions(
            [draft("a", "Delete me", { id: "to-delete" })],
            store
          )
      );

      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.expect(Locator.text("Delete me")).toExist();

      yield* play.click(
        HtmlLocator.role("button", { name: "Șterge întrebarea" })
      );

      yield* play.expect(rows()).toHaveCount(0);
      assert.deepStrictEqual(customQuestionsSnapshot(store), []);
      yield* play.expect(Locator.text("Întrebarea a fost ștearsă.")).toExist();

      yield* play.click(HtmlLocator.role("button", { name: "Anulează" }));

      yield* play.expect(rows()).toHaveCount(1);
      assert.strictEqual(customQuestionsSnapshot(store).length, 1);
    }).pipe(Effect.scoped, Effect.provide(listLayer(store)));
  });

  it.effect("emits the question id when edit is pressed", () => {
    const store = createUserStore();

    return Effect.gen(function* editsQuestion() {
      yield* Effect.promise(
        async () =>
          await addCustomQuestions(
            [draft("a", "Edit me", { id: "to-edit" })],
            store
          )
      );

      const play = yield* HtmlPlay.make(QuestionList, {});

      yield* play.click(
        HtmlLocator.role("button", { name: "Editează întrebarea" })
      );

      assert.deepStrictEqual(play.root.emitted.at(-1), {
        _tag: "RequestedEdit",
        id: "to-edit",
        label: "Edit me",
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
        QuestionEdits.layerFor(store),
        LoadCategoria.toLayer(() => Effect.succeed({})),
        Categories.layerFor(store),
        Query.layer()
      ).pipe(Layer.provideMerge(TestHost.layer()));

    it.effect("renders the thumbnail from the media stream", () => {
      const store = createUserStore();
      const blob = new Blob([Uint8Array.from([137, 80, 78, 71])], {
        type: "image/png",
      });

      return Effect.gen(function* rendersThumbnail() {
        yield* Effect.promise(
          async () =>
            await addCustomQuestions(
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
        yield* play.mounted(StoredMediaImageReveal, true);
        yield* play
          .expect(Locator.attr("src", mediaUrl))
          .toHaveAttribute("alt", "");
      }).pipe(Effect.scoped, Effect.provide(mediaLayer(store)));
    });
  });

  describe("built-in questions", () => {
    const corpus: Catego = {
      a: [
        {
          id: "a-1",
          q: "Original prompt",
          ans: { a: "Right", b: "Wrong" },
          v: "a",
        },
        {
          id: "a-2",
          q: "Second prompt",
          ans: { a: "Yes", b: "No" },
          v: "a",
        },
      ],
    };

    it.effect("lists the category's built-in questions", () => {
      const store = createUserStore();

      return Effect.gen(function* listsBuiltIns() {
        const play = yield* HtmlPlay.make(QuestionList, { category: "a" });

        yield* play.expect(Locator.text("Original prompt")).toExist();
        yield* play.expect(Locator.text("Second prompt")).toExist();
        yield* play.expect(builtInRow()).toExist();
      }).pipe(Effect.scoped, Effect.provide(listLayer(store, corpus)));
    });

    it.effect("filters the built-in questions by their text", () => {
      const store = createUserStore();

      return Effect.gen(function* filtersBuiltIns() {
        const play = yield* HtmlPlay.make(QuestionList, { category: "a" });

        yield* play.click(
          HtmlLocator.role("button", { name: "Caută întrebări" })
        );
        yield* play.expect(filterField()).toBeFocused();
        yield* play.type(filterField(), "second");
        yield* TestClock.adjust("250 millis");

        yield* play.expect(Locator.text("Second prompt")).toExist();
        yield* play.expect(Locator.text("Original prompt")).toBeAbsent();
        yield* play.click(HtmlLocator.role("button", { name: "Anulează" }));
        yield* play.expect(filterField()).toHaveValue("");
        yield* play.expect(Locator.text("Original prompt")).toExist();
        yield* play
          .expect(HtmlLocator.role("button", { name: "Adaugă întrebare" }))
          .toExist();
      }).pipe(Effect.scoped, Effect.provide(listLayer(store, corpus)));
    });

    it.effect("shows the stored edit and resets it", () => {
      const store = createUserStore();

      return Effect.gen(function* resetsEdit() {
        yield* Effect.promise(
          async () =>
            await saveQuestionEdit(
              {
                id: "a-1",
                categoria: "a",
                primaryLang: "ro",
                correct: ["a"],
                q: { text: { ro: "Edited prompt" } },
                ans: {
                  a: { text: { ro: "Edited right" } },
                  b: { text: { ro: "Edited wrong" } },
                },
              },
              store
            )
        );

        const play = yield* HtmlPlay.make(QuestionList, { category: "a" });

        yield* play.expect(Locator.text("Edited prompt")).toExist();
        yield* play.expect(Locator.text("Original prompt")).toBeAbsent();

        yield* play.click(
          Locator.inside(
            builtInRow(),
            HtmlLocator.role("button", { name: "Revino la original" })
          )
        );

        yield* play.expect(Locator.text("Original prompt")).toExist();
        assert.deepStrictEqual(questionEditsSnapshot(store), []);

        yield* play.click(HtmlLocator.role("button", { name: "Anulează" }));

        yield* play.expect(Locator.text("Edited prompt")).toExist();
        assert.strictEqual(questionEditsSnapshot(store).length, 1);
      }).pipe(Effect.scoped, Effect.provide(listLayer(store, corpus)));
    });
  });
});
