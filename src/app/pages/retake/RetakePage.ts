import { Command, Component, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { cn } from "cn";
import { Effect, Schema, Stream } from "effect";
import type { AsyncResult as AsyncResultValue } from "effect/reactivity/AsyncResult";

import { FinishedCard } from "@/app/components/FinishedCard.ts";
import { TestView, correctKeysOf } from "@/app/pages/categoria/TestView.ts";
import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { AppRoute, QuestionLocation } from "@/app/routes.ts";
import { tick } from "@/app/services/haptics.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { buttonVariants } from "@/app/ui/button.ts";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { categoryLabel } from "@/lib/categories";
import { toQuizQuestion } from "@/lib/db/custom-question-codec";
import type { StoredCustomQuestion } from "@/lib/db/custom-question-codec";
import { categoryStats } from "@/lib/db/progress";
import { LANGUAGES, isRecord } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";
import type { Catego, Category } from "@/lib/quiz-types";

const ProgressModel = Schema.Struct({
  corecte: Schema.Array(Schema.String),
  gresite: Schema.Array(Schema.String),
});

const isStoredCustomQuestions = (
  value: unknown
): value is readonly StoredCustomQuestion[] =>
  Array.isArray(value) &&
  value.every(
    (item) =>
      isRecord(item) &&
      typeof item.id === "string" &&
      typeof item.categoria === "string"
  );

const CustomQuestions = Schema.declare(isStoredCustomQuestions);

const RetakePageMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedCustomQuestions: { questions: CustomQuestions },
  ChangedProgress: { progress: ProgressModel },
  ToggledAnswer: { key: Schema.String },
  RequestedVerify: {},
  RequestedNext: {},
});

export { RetakePageMessage };

export class RecordRetakeAnswer extends Command.Service<RecordRetakeAnswer>()(
  "retake/RecordRetakeAnswer",
  { args: { id: Schema.String, correct: Schema.Boolean } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildRetakeAnswerRecorder() {
      const userData = yield* UserData;
      return ({
        id,
        correct,
      }: {
        readonly id: string;
        readonly correct: boolean;
      }) => userData.recordAnswer({ id, correct });
    })
  );
}

const goToRetake = (categoria: string, nr: number) =>
  Router.push(
    AppRoute,
    AppRoute.Retake({ params: { categoria, nr: String(nr) } })
  ).pipe(Command.asNoop);

const questionIndex = (
  location: QuestionLocation
): { readonly categoria: string; readonly nr: number } | undefined =>
  location._tag === "Question"
    ? { categoria: location.categoria, nr: location.nr }
    : undefined;

const corpusOf = (
  result: AsyncResultValue<Catego, string>
): Catego | undefined => (result._tag === "Success" ? result.value : undefined);

const questionsFor = (
  corpus: Catego | undefined,
  custom: readonly StoredCustomQuestion[],
  categoria: string,
  language: Language
): readonly Category[] => [
  ...(corpus?.[categoria] ?? []),
  ...custom.flatMap((question) =>
    question.categoria === categoria ? [toQuizQuestion(question, language)] : []
  ),
];

const wrongQuestionsOf = (
  questions: readonly Category[],
  gresite: readonly string[]
): readonly Category[] => {
  const wrong = new Set(gresite);
  return questions.filter((question) => wrong.has(question.id));
};

const retakeQuestionOf = (
  location: QuestionLocation,
  result: AsyncResultValue<Catego, string>,
  custom: readonly StoredCustomQuestion[],
  language: Language,
  gresite: readonly string[]
): Category | undefined => {
  const index = questionIndex(location);
  if (index === undefined) {
    return undefined;
  }
  return wrongQuestionsOf(
    questionsFor(corpusOf(result), custom, index.categoria, language),
    gresite
  )[index.nr];
};

interface StatusCardOptions {
  readonly title: string;
  readonly description: string;
  readonly linkLabel: string;
  readonly href: string;
}

const StatusCard = <Msg>(h: Html.H<Msg>, options: StatusCardOptions) =>
  h.div.class("animate-in fade-in zoom-in duration-300").children(
    Card(h, { class: "mx-auto max-w-md" }).children(
      CardHeader(h).children(
        CardTitle(h).children(options.title),
        CardDescription(h).children(options.description)
      ),
      CardFooter(h).children(
        h.a
          .class(cn(buttonVariants({ variant: "outline" }), "w-full"))
          .attr("href", options.href)
          .children(options.linkLabel)
      )
    )
  );

const LoadingView = <Msg>(h: Html.H<Msg>) =>
  h.div
    .class("flex min-h-[50svh] items-center justify-center")
    .children(
      h.p.class("text-muted-foreground animate-pulse").children("Loading…")
    );

const RetakePageBase = Html.component({
  name: "RetakePage",
  props: Schema.Struct({ location: QuestionLocation }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    customQuestions: CustomQuestions,
    progress: ProgressModel,
    selected: Schema.Array(Schema.String),
    checked: Schema.Boolean,
  }),
  message: RetakePageMessage,
  queries: {
    categoria: {
      query: LoadCategoria,
      restore: false,
      args: ({ model, props }) =>
        props.location._tag === "Question"
          ? { language: model.language }
          : undefined,
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    customQuestions: [],
    progress: { corecte: [], gresite: [] },
    selected: [],
    checked: false,
  }),
  update: ($, message) =>
    RetakePageMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedCustomQuestions: ({ questions }) =>
        $.evolve({ customQuestions: questions }),
      ChangedProgress: ({ progress }) => $.evolve({ progress }),
      ToggledAnswer: ({ key }) =>
        $.model.checked
          ? $.model
          : (tick(),
            $.evolve({
              selected: (keys) =>
                keys.includes(key)
                  ? keys.filter((candidate) => candidate !== key)
                  : [...keys, key],
            })),
      RequestedVerify: () => {
        const question = retakeQuestionOf(
          $.props.location,
          $.queries.categoria,
          $.model.customQuestions,
          $.model.language,
          $.model.progress.gresite
        );
        if (
          $.model.checked ||
          $.model.selected.length === 0 ||
          question === undefined
        ) {
          return $.model;
        }
        const correctKeys = correctKeysOf(question);
        const correct =
          $.model.selected.length === correctKeys.length &&
          $.model.selected.every((key) => correctKeys.includes(key));
        return $.evolve({ checked: true }).run(
          RecordRetakeAnswer.make({ id: question.id, correct })
        );
      },
      RequestedNext: () => {
        const index = questionIndex($.props.location);
        return index === undefined
          ? $.model
          : $.run(goToRetake(index.categoria, index.nr + 1)).viewTransition();
      },
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          RetakePageMessage.ChangedLanguage({ language })
        )
      )
    ),
    Subscription.make(
      "customQuestions",
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.customQuestions),
        Stream.map((questions) =>
          RetakePageMessage.ChangedCustomQuestions({ questions })
        )
      )
    ),
    Subscription.make(
      "progress",
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.progress),
        Stream.map((progress) =>
          RetakePageMessage.ChangedProgress({ progress })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language } = model;
    const { location } = h.props;

    if (location._tag === "InvalidCategory") {
      return StatusCard(h, {
        title: translate(language, "errorPage.heading"),
        description: `${translate(language, "common.category")}: ${
          location.categoria
        }`,
        linkLabel: translate(language, "common.home"),
        href: AppRoute.Home.href(),
      });
    }

    if (location._tag === "InvalidNumber") {
      return StatusCard(h, {
        title: translate(language, "errorPage.heading"),
        description: `${translate(language, "common.question")}: ${
          location.nr
        }`,
        linkLabel: translate(language, "common.home"),
        href: AppRoute.Home.href(),
      });
    }

    if (h.queries.categoria._tag === "Initial") {
      return LoadingView(h);
    }

    if (h.queries.categoria._tag === "Failure") {
      return StatusCard(h, {
        title: translate(language, "errorPage.heading"),
        description: translate(language, "errorPage.title"),
        linkLabel: translate(language, "common.home"),
        href: AppRoute.Home.href(),
      });
    }

    const { categoria, nr } = location;
    const questions = questionsFor(
      corpusOf(h.queries.categoria),
      model.customQuestions,
      categoria,
      language
    );
    const total = questions.length;

    if (total === 0) {
      return StatusCard(h, {
        title: categoryLabel(categoria),
        description: translate(language, "custom.empty"),
        linkLabel: translate(language, "common.home"),
        href: AppRoute.Home.href(),
      });
    }

    const stats = categoryStats(
      {
        corecte: [...model.progress.corecte],
        gresite: [...model.progress.gresite],
      },
      categoria,
      total
    );
    const question = wrongQuestionsOf(questions, model.progress.gresite)[nr];

    if (question === undefined) {
      return FinishedCard(h, {
        key: "finished",
        props: {
          language,
          categoria,
          correct: stats.correct,
          wrong: stats.wrong,
          total,
        },
      });
    }

    return TestView(h, {
      question,
      categoria,
      selected: model.selected,
      checked: model.checked,
      checkLabel: translate(language, "test.check"),
      nextLabel: translate(language, "test.next"),
      onToggleAnswer: (key) => RetakePageMessage.ToggledAnswer({ key }),
      onVerify: RetakePageMessage.RequestedVerify(),
      onNext: RetakePageMessage.RequestedNext(),
    });
  },
});

export const RetakePage = Component.provide(RetakePageBase, [
  RecordRetakeAnswer.layer,
]);
