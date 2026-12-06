import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { StoredMediaImageReveal } from "@/app/components/StoredMediaImage.ts";
import { Categories } from "@/app/queries/Categories.ts";
import { CustomQuestions } from "@/app/queries/CustomQuestions.ts";
import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { Progress } from "@/app/queries/Progress.ts";
import { QuestionEdits } from "@/app/queries/QuestionEdits.ts";
import { AppRoute } from "@/app/routes.ts";
import type { QuestionLocation } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import {
  RailPreference,
  createRailPreference,
} from "@/app/services/rail-preference.ts";
import { ThemeService, createTheme } from "@/app/services/theme.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { addCustomQuestion } from "@/lib/db/custom-questions";
import { progressSnapshot } from "@/lib/db/progress";
import { saveQuestionEdit } from "@/lib/db/question-edits";
import { createUserStore } from "@/lib/db/store";
import type { CustomQuestionDraft } from "@/lib/db/types";
import type { Category, Catego } from "@/lib/quiz-types";

import { App } from "../../App.ts";
import { QuizPage } from "./QuizPage.ts";

const quizLayer = (store: MergeableStore, corpus: Catego, url = "/") =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    RailPreference.layerFor(createRailPreference()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(corpus)),
    Router.memory({ routes: AppRoute, url })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const mediaLayer = (store: MergeableStore, corpus: Catego, mediaUrl: string) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    RailPreference.layerFor(createRailPreference()),
    ThemeService.layerFor(createTheme()),
    Layer.effect(
      UserData,
      Effect.gen(function* overridesMediaUrl() {
        const service = yield* UserData;
        return { ...service, mediaUrl: () => Stream.succeed(mediaUrl) };
      })
    ).pipe(Layer.provide(UserData.layerFor(store))),
    Progress.layerFor(store),
    CustomQuestions.layerFor(store),
    QuestionEdits.layerFor(store),
    Categories.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(corpus)),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const failingLayer = (store: MergeableStore, url = "/") =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    RailPreference.layerFor(createRailPreference()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.fail("The corpus query failed")),
    Router.memory({ routes: AppRoute, url })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const pendingLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    RailPreference.layerFor(createRailPreference()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.never),
    Router.memory({ routes: AppRoute, url: "/" })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const appLayer = (
  store: MergeableStore,
  corpus: Catego,
  history: ReturnType<typeof Router.memoryHistory>
) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    RailPreference.layerFor(createRailPreference()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(corpus)),
    Router.memory({ routes: AppRoute, history })
  ).pipe(Layer.provideMerge(TestHost.layer()));

const question = (
  id: string,
  text: string,
  answers: Record<string, string>,
  correct: string
): Category => ({
  id,
  q: text,
  ans: answers,
  v: correct,
});

const twoAnswers = (right: string, wrong: string) => ({
  a: right,
  b: wrong,
});

const questionAt = (categoria: string, nr: number) =>
  ({ _tag: "Question", categoria, nr }) as const satisfies QuestionLocation;

const oneQuestion: Catego = {
  a: [
    question(
      "a-1",
      "First question",
      twoAnswers("Right one", "Wrong one"),
      "a"
    ),
  ],
};

const twoQuestions: Catego = {
  a: [
    question(
      "a-1",
      "First question",
      twoAnswers("Right one", "Wrong one"),
      "a"
    ),
    question(
      "a-2",
      "Second question",
      twoAnswers("Right two", "Wrong two"),
      "a"
    ),
  ],
};

const tenQuestions: Catego = {
  a: Array.from({ length: 10 }, (_, index) =>
    question(
      `a-${index + 1}`,
      `Question ${index + 1}`,
      twoAnswers(`Right ${index + 1}`, `Wrong ${index + 1}`),
      "a"
    )
  ),
};

const check = () =>
  HtmlLocator.role("button", { name: "Verifică răspunsurile" });
const nextQuestion = () => HtmlLocator.role("button", { name: "Următoarea" });
const answer = (text: string) =>
  HtmlLocator.role("button", { name: new RegExp(text, "u") });

describe(QuizPage, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect(
    "enables verify after a selection and records a correct answer",
    () => {
      const store = createUserStore();

      return Effect.gen(function* verifiesCorrectAnswer() {
        const play = yield* HtmlPlay.make(QuizPage, {
          location: questionAt("a", 0),
        });

        yield* play.expect(Locator.text("First question")).toExist();

        yield* play.expect(check()).toBeDisabled(true);

        yield* play.click(answer("Right one"));

        yield* play.expect(check()).toBeDisabled(false);

        yield* play.click(answer("Right one"));

        yield* play.expect(check()).toBeDisabled(true);

        yield* play.click(answer("Right one"));

        yield* play.expect(check()).toBeDisabled(false);

        yield* play.click(check());

        yield* play.expect(nextQuestion()).toExist();
        yield* play.expect(Locator.text("First question")).toExist();
        yield* play
          .expect(answer("Right one"))
          .toHaveAttribute("data-answer-state", "correct-selected");
        yield* play
          .expect(answer("Wrong one"))
          .toHaveAttribute("data-answer-state", "muted");

        assert.deepStrictEqual(progressSnapshot(store), {
          corecte: ["a-1"],
          gresite: [],
        });
      }).pipe(Effect.scoped, Effect.provide(quizLayer(store, oneQuestion)));
    }
  );

  it.effect(
    "records a wrong answer and marks the missed and picked answers",
    () => {
      const store = createUserStore();

      return Effect.gen(function* verifiesWrongAnswer() {
        const play = yield* HtmlPlay.make(QuizPage, {
          location: questionAt("a", 0),
        });

        yield* play.click(answer("Wrong one"));
        yield* play.click(check());

        yield* play
          .expect(answer("Wrong one"))
          .toHaveAttribute("data-answer-state", "wrong");
        yield* play
          .expect(answer("Right one"))
          .toHaveAttribute("data-answer-state", "correct");

        assert.deepStrictEqual(progressSnapshot(store), {
          corecte: [],
          gresite: ["a-1"],
        });
      }).pipe(Effect.scoped, Effect.provide(quizLayer(store, oneQuestion)));
    }
  );

  it.effect(
    "advances to the next question and changes the route number",
    () => {
      const store = createUserStore();
      const history = Router.memoryHistory("/categoria/a/0");

      return Effect.gen(function* advancesToNextQuestion() {
        const play = yield* HtmlPlay.make(App, {
          route: AppRoute.Categoria({ params: { categoria: "a", nr: "0" } }),
        });

        yield* play.expect(Locator.text("First question")).toExist();
        yield* play.expect(Locator.text("întrebarea 1 din 2")).toExist();

        yield* play.click(answer("Right one"));
        yield* play.click(check());
        yield* play.click(nextQuestion());

        yield* play.expect(Locator.text("Second question")).toExist();
        yield* play.expect(Locator.text("întrebarea 2 din 2")).toExist();
        yield* play.expect(Locator.text("First question")).toBeAbsent();

        assert.deepStrictEqual(history.entries(), [
          "/categoria/a/0",
          "/categoria/a/1",
        ]);
        assert.strictEqual(history.index(), 1);
      }).pipe(
        Effect.scoped,
        Effect.provide(appLayer(store, twoQuestions, history))
      );
    }
  );

  it.effect("resumes at the question in the route", () => {
    const store = createUserStore();

    return Effect.gen(function* resumesAtSeventhQuestion() {
      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 7),
      });

      yield* play.expect(Locator.text("Question 8")).toExist();
    }).pipe(Effect.scoped, Effect.provide(quizLayer(store, tenQuestions)));
  });

  it.effect("renders the finished card at and past the last question", () => {
    const store = createUserStore();
    const layer = quizLayer(store, twoQuestions);

    return Effect.gen(function* finishesTheSet() {
      const atEnd = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 2),
      });
      yield* atEnd
        .expect(Locator.text("ai răspuns corect la toate întrebările"))
        .toExist();
      yield* atEnd.expect(Locator.text("Felicitări")).toExist();
      yield* atEnd
        .expect(HtmlLocator.role("link", { name: "acasă" }))
        .toHaveAttribute("href", "/");

      const pastEnd = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 3),
      });
      yield* pastEnd
        .expect(Locator.text("ai răspuns corect la toate întrebările"))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(layer));
  });

  it.effect("renders a deliberate message for an invalid category", () => {
    const store = createUserStore();

    return Effect.gen(function* rejectsCategory() {
      const play = yield* HtmlPlay.make(QuizPage, {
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
      const play = yield* HtmlPlay.make(QuizPage, {
        location: { _tag: "InvalidNumber", nr: "abc" },
      });

      yield* play.expect(Locator.text("Ceva nu a funcționat")).toExist();
      yield* play.expect(Locator.text("întrebarea: abc")).toExist();
    }).pipe(Effect.scoped, Effect.provide(pendingLayer(store)));
  });

  it.effect("renders loading while the corpus query is pending", () => {
    const store = createUserStore();

    return Effect.gen(function* waitsForCorpus() {
      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 0),
      });

      yield* play.expect(Locator.text("Loading…")).toExist();
    }).pipe(Effect.scoped, Effect.provide(pendingLayer(store)));
  });

  it.effect("renders a deliberate message when the corpus query fails", () => {
    const store = createUserStore();

    return Effect.gen(function* reportsQueryFailure() {
      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 0),
      });

      yield* play.expect(Locator.text("Ceva nu a funcționat")).toExist();
      yield* play.expect(Locator.text("Reîncearcă")).toExist();
    }).pipe(Effect.scoped, Effect.provide(failingLayer(store)));
  });

  it.effect("renders an empty category without the quiz", () => {
    const store = createUserStore();

    return Effect.gen(function* reportsEmptyCategory() {
      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 0),
      });

      yield* play.expect(Locator.text("Motociclete")).toExist();
      yield* play
        .expect(Locator.text("Nu ai adăugat încă nicio întrebare"))
        .toExist();
      yield* play.expect(check()).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(quizLayer(store, {})));
  });

  it.effect("compares a multi-answer selection as a set", () => {
    const store = createUserStore();
    const multi: Catego = {
      a: [
        question(
          "a-1",
          "Multi question",
          { a: "One", b: "Two", c: "Three" },
          "ab"
        ),
      ],
    };

    return Effect.gen(function* comparesAnswerSets() {
      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 0),
      });

      yield* play.click(answer("Two"));
      yield* play.click(answer("One"));
      yield* play.click(check());

      assert.deepStrictEqual(progressSnapshot(store), {
        corecte: ["a-1"],
        gresite: [],
      });
    }).pipe(Effect.scoped, Effect.provide(quizLayer(store, multi)));
  });

  it.effect("marks a partial multi-answer selection wrong", () => {
    const store = createUserStore();
    const multi: Catego = {
      a: [
        question(
          "a-1",
          "Multi question",
          { a: "One", b: "Two", c: "Three" },
          "ab"
        ),
      ],
    };

    return Effect.gen(function* rejectsPartialSelection() {
      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 0),
      });

      yield* play.click(answer("One"));
      yield* play.click(check());

      assert.deepStrictEqual(progressSnapshot(store), {
        corecte: [],
        gresite: ["a-1"],
      });
    }).pipe(Effect.scoped, Effect.provide(quizLayer(store, multi)));
  });

  it.effect("appends the custom questions after the corpus questions", () => {
    const store = createUserStore();
    const draft: CustomQuestionDraft = {
      categoria: "a",
      correct: ["a"],
      q: { text: { ro: "Custom question" } },
      ans: {
        a: { text: { ro: "Custom right" } },
        b: { text: { ro: "Custom wrong" } },
      },
    };

    return Effect.gen(function* joinsCustomQuestions() {
      yield* Effect.promise(async () => await addCustomQuestion(draft, store));

      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 1),
      });

      yield* play.expect(Locator.text("Custom question")).toExist();

      const past = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 2),
      });
      yield* past
        .expect(Locator.text("ai răspuns corect la toate întrebările"))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(quizLayer(store, oneQuestion)));
  });

  it.effect("renders a stored edit instead of the built-in question", () => {
    const store = createUserStore();

    return Effect.gen(function* rendersEdit() {
      yield* Effect.promise(
        async () =>
          await saveQuestionEdit(
            {
              id: "a-1",
              categoria: "a",
              primaryLang: "ro",
              correct: ["a"],
              q: { text: { ro: "Edited question" } },
              ans: {
                a: { text: { ro: "Edited right" } },
                b: { text: { ro: "Edited wrong" } },
              },
            },
            store
          )
      );

      const play = yield* HtmlPlay.make(QuizPage, {
        location: questionAt("a", 0),
      });

      yield* play.expect(Locator.text("Edited question")).toExist();
      yield* play.expect(Locator.text("First question")).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(quizLayer(store, oneQuestion)));
  });

  describe("answer images", () => {
    it.effect("renders an answer image from the media stream", () => {
      const store = createUserStore();
      const blob = new Blob([Uint8Array.from([137, 80, 78, 71])], {
        type: "image/png",
      });
      const draft: CustomQuestionDraft = {
        categoria: "a",
        correct: ["a"],
        q: { text: { ro: "Custom question" } },
        ans: {
          a: { text: { ro: "Custom right" }, image: blob },
          b: { text: { ro: "Custom wrong" } },
        },
      };

      return Effect.gen(function* rendersAnswerImage() {
        yield* Effect.promise(
          async () => await addCustomQuestion(draft, store)
        );

        const play = yield* HtmlPlay.make(QuizPage, {
          location: questionAt("a", 0),
        });

        yield* play.expect(Locator.text("Custom question")).toExist();
        yield* play.mounted(StoredMediaImageReveal, true);
        yield* play
          .expect(Locator.attr("src", "blob:answer-image"))
          .toHaveAttribute("alt", "");
      }).pipe(
        Effect.scoped,
        Effect.provide(mediaLayer(store, {}, "blob:answer-image"))
      );
    });
  });
});
