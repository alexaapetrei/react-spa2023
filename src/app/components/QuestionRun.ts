import { Command, Component, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { cn } from "cn";
import { Effect, Schema, Stream } from "effect";
import type { AsyncResult as AsyncResultValue } from "effect/reactivity/AsyncResult";

import {
  CategoryFinishedCard,
  FinishedCard,
} from "@/app/components/FinishedCard.ts";
import { RecordQuizAnswer } from "@/app/components/RecordQuizAnswer.ts";
import { RecordRetakeAnswer } from "@/app/components/RecordRetakeAnswer.ts";
import { TestView, correctKeysOf } from "@/app/pages/categoria/TestView.ts";
import {
  Categories,
  categoriesOf,
  hiddenCategoriesOf,
} from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { Progress, progressOf } from "@/app/queries/Progress.ts";
import { QuestionEdits, questionEditsOf } from "@/app/queries/QuestionEdits.ts";
import {
  AppRoute,
  QuestionLocation,
  isPastLastQuestion,
} from "@/app/routes.ts";
import { tick } from "@/app/services/haptics.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { labelOf } from "@/lib/db/categories";
import { toQuizQuestion } from "@/lib/db/custom-question-codec";
import type { StoredCustomQuestion } from "@/lib/db/custom-question-codec";
import { restoreCategory } from "@/lib/db/hidden-categories";
import { categoryStats } from "@/lib/db/progress";
import type { StoredQuestionEdit } from "@/lib/db/question-edits";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";
import type { Catego, Category } from "@/lib/quiz-types";

const QUESTION_KINDS = ["quiz", "retake"] as const;

type QuestionKind = (typeof QUESTION_KINDS)[number];

const QuestionRunMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ToggledAnswer: { key: Schema.String },
  RequestedVerify: {},
  RequestedNext: {},
  RequestedRestore: {},
});

export { QuestionRunMessage };

class RestoreHiddenCategory extends Command.Service<RestoreHiddenCategory>()(
  "categories/RestoreHiddenCategoryFromCard",
  { args: { id: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildHiddenCategoryRestorer() {
      const store = yield* Effect.serviceOption(UserStore);
      return ({ id }: { readonly id: string }) =>
        store._tag === "Some"
          ? Effect.sync(() => {
              restoreCategory(id, store.value);
            })
          : Effect.void;
    })
  );
}

const questionRouteOf = (kind: QuestionKind, categoria: string, nr: number) => {
  const params = { categoria, nr: String(nr) };
  return kind === "quiz"
    ? AppRoute.Categoria({ params })
    : AppRoute.Retake({ params });
};

const goToQuestion = (kind: QuestionKind, categoria: string, nr: number) =>
  Router.push(AppRoute, questionRouteOf(kind, categoria, nr)).pipe(
    Command.asNoop
  );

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
  edits: readonly StoredQuestionEdit[],
  custom: readonly StoredCustomQuestion[],
  categoria: string,
  language: Language
): readonly Category[] => {
  const editById = new Map(edits.map((edit) => [edit.id, edit]));
  return [
    ...(corpus?.[categoria] ?? []).map((question) => {
      const edit = editById.get(question.id);
      return edit === undefined ? question : toQuizQuestion(edit, language);
    }),
    ...custom.flatMap((question) =>
      question.categoria === categoria
        ? [toQuizQuestion(question, language)]
        : []
    ),
  ];
};

const wrongQuestionsOf = (
  questions: readonly Category[],
  gresite: readonly string[]
): readonly Category[] => {
  const wrong = new Set(gresite);
  return questions.filter((question) => wrong.has(question.id));
};

const questionsOf = (
  kind: QuestionKind,
  questions: readonly Category[],
  gresite: readonly string[]
): readonly Category[] =>
  kind === "retake" ? wrongQuestionsOf(questions, gresite) : questions;

const selectedQuestionOf = (
  kind: QuestionKind,
  location: QuestionLocation,
  result: AsyncResultValue<Catego, string>,
  edits: readonly StoredQuestionEdit[],
  custom: readonly StoredCustomQuestion[],
  language: Language,
  gresite: readonly string[]
): Category | undefined => {
  const index = questionIndex(location);
  if (index === undefined) {
    return undefined;
  }
  return questionsOf(
    kind,
    questionsFor(corpusOf(result), edits, custom, index.categoria, language),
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

interface RemovedCategoryCardOptions<Msg> {
  readonly title: string;
  readonly description: string;
  readonly restoreLabel: string;
  readonly backLabel: string;
  readonly onRestore: Msg;
}

const RemovedCategoryCard = <Msg>(
  h: Html.H<Msg>,
  options: RemovedCategoryCardOptions<Msg>
) =>
  h.div.class("animate-in fade-in zoom-in duration-300").children(
    Card(h, { class: "mx-auto max-w-md" })
      .attr("data-slot", "removed-category")
      .children(
        CardHeader(h).children(
          CardTitle(h).children(options.title),
          CardDescription(h).children(options.description)
        ),
        CardFooter(h, { class: "flex flex-col gap-2" }).children(
          Button(h, {
            class: "w-full",
            onPress: options.onRestore,
          }).children(options.restoreLabel),
          h.a
            .class(cn(buttonVariants({ variant: "outline" }), "w-full"))
            .attr("href", AppRoute.Sets.href())
            .children(options.backLabel)
        )
      )
  );

const LoadingView = <Msg>(h: Html.H<Msg>) =>
  h.div
    .class("flex min-h-[50svh] items-center justify-center")
    .children(
      h.p.class("text-muted-foreground animate-pulse").children("Loading…")
    );

const QuestionRunBase = Html.component({
  name: "QuestionRun",
  props: Schema.Struct({
    kind: Schema.Literals(QUESTION_KINDS),
    location: QuestionLocation,
  }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    selected: Schema.Array(Schema.String),
    checked: Schema.Boolean,
  }),
  message: QuestionRunMessage,
  queries: {
    categoria: {
      query: LoadCategoria,
      restore: false,
      args: ({ model, props }) =>
        props.location._tag === "Question"
          ? { language: model.language }
          : undefined,
    },
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
    },
    questionEdits: {
      query: QuestionEdits,
      args: () => ({}),
    },
    categories: {
      query: Categories,
      args: () => ({}),
    },
    progress: {
      query: Progress,
      args: ({ props }) => (props.kind === "retake" ? {} : undefined),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    selected: [],
    checked: false,
  }),
  update: ($, message) =>
    QuestionRunMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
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
        const gresite =
          $.props.kind === "retake"
            ? progressOf($.queries.progress).gresite
            : [];
        const question = selectedQuestionOf(
          $.props.kind,
          $.props.location,
          $.queries.categoria,
          questionEditsOf($.queries.questionEdits),
          customQuestionsOf($.queries.customQuestions),
          $.model.language,
          gresite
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
        const checked = $.evolve({ checked: true });
        return $.props.kind === "quiz"
          ? checked.run(RecordQuizAnswer.make({ id: question.id, correct }))
          : checked.run(RecordRetakeAnswer.make({ id: question.id, correct }));
      },
      RequestedNext: () => {
        const index = questionIndex($.props.location);
        return index === undefined
          ? $.model
          : $.run(
              goToQuestion($.props.kind, index.categoria, index.nr + 1)
            ).viewTransition();
      },
      RequestedRestore: () => {
        const index = questionIndex($.props.location);
        return index === undefined
          ? $.model
          : $.run(RestoreHiddenCategory.make({ id: index.categoria }));
      },
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          QuestionRunMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language } = model;
    const { kind, location } = h.props;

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

    if (h.queries.categories._tag === "Initial") {
      return LoadingView(h);
    }

    const { categoria, nr } = location;
    const hidden = hiddenCategoriesOf(h.queries.categories).some(
      (category) => category.id === categoria
    );

    if (hidden) {
      return RemovedCategoryCard(h, {
        title: translate(language, "removed.cardTitle"),
        description: translate(language, "removed.cardDescription"),
        restoreLabel: translate(language, "removed.restore"),
        backLabel: translate(language, "nav.sets"),
        onRestore: QuestionRunMessage.RequestedRestore(),
      });
    }

    const questions = questionsFor(
      corpusOf(h.queries.categoria),
      questionEditsOf(h.queries.questionEdits),
      customQuestionsOf(h.queries.customQuestions),
      categoria,
      language
    );
    const total = questions.length;
    const categories = categoriesOf(h.queries.categories);
    const category = categories.find((candidate) => candidate.id === categoria);

    if (category === undefined) {
      return StatusCard(h, {
        title: translate(language, "custom.notFoundTitle"),
        description: translate(language, "custom.notFoundDescription"),
        linkLabel: translate(language, "nav.sets"),
        href: AppRoute.Sets.href(),
      });
    }

    if (total === 0) {
      const label = labelOf(categories, categoria, language);
      if (!category.builtIn || kind === "retake") {
        return StatusCard(h, {
          title: label,
          description: translate(
            language,
            kind === "retake" ? "custom.nothingToRetake" : "custom.emptyTitle"
          ),
          linkLabel: translate(language, "custom.addQuestion"),
          href: AppRoute.CustomQuestions.href({
            search: { category: categoria },
          }),
        });
      }
      return StatusCard(h, {
        title: label,
        description: translate(language, "custom.empty"),
        linkLabel: translate(language, "common.home"),
        href: AppRoute.Home.href(),
      });
    }

    const gresite =
      kind === "retake" ? progressOf(h.queries.progress).gresite : [];
    const question = questionsOf(kind, questions, gresite)[nr];

    if (
      question === undefined ||
      (kind === "quiz" && isPastLastQuestion(nr, total))
    ) {
      if (kind === "retake") {
        const stats = categoryStats(
          progressOf(h.queries.progress),
          categoria,
          total
        );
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
      return CategoryFinishedCard(h, {
        key: "finished",
        props: { language, categoria, total },
      });
    }

    return TestView(h, {
      question,
      categoria,
      selected: model.selected,
      checked: model.checked,
      checkLabel: translate(language, "test.check"),
      nextLabel: translate(language, "test.next"),
      onToggleAnswer: (key) => QuestionRunMessage.ToggledAnswer({ key }),
      onVerify: QuestionRunMessage.RequestedVerify(),
      onNext: QuestionRunMessage.RequestedNext(),
    });
  },
});

export const QuestionRun = Component.provide(QuestionRunBase, [
  RecordQuizAnswer.layer,
  RecordRetakeAnswer.layer,
  RestoreHiddenCategory.layer,
]);
