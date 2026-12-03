import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { Progress, progressOf } from "@/app/queries/Progress.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { Progress as ProgressBar } from "@/app/ui/progress.ts";
import { Skeleton } from "@/app/ui/skeleton.ts";
import { CATEGORY_IDS } from "@/lib/categories";
import type { StoredCategory } from "@/lib/db/categories";
import { labelFor } from "@/lib/db/categories";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { categoryOf, categoryStats } from "@/lib/db/progress";
import type { QuizProgress } from "@/lib/db/progress";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";
import type { Catego } from "@/lib/quiz-types";

const CategoryProgressModel = Schema.Struct({
  correct: Schema.Number,
  wrong: Schema.Number,
});

type CategoryProgress = typeof CategoryProgressModel.Type;

const SetCardProps = Schema.Struct({
  category: Schema.String,
  label: Schema.String,
  total: Schema.Number,
  correct: Schema.Number,
  wrong: Schema.Number,
});

const SetCard = Html.component({
  name: "SetCard",
  props: SetCardProps,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const { category, label, total, correct, wrong } = h.props;
    const answered = correct + wrong;
    const percentage = total > 0 ? (answered / total) * 100 : 0;

    return h.a
      .attr(
        "href",
        AppRoute.Categoria.href({
          params: { categoria: category, nr: String(answered) },
        })
      )
      .children(
        Card(h, {
          class: "hover:bg-accent/50 cursor-pointer transition-colors",
        })
          .attr("data-empty", total === 0 ? "true" : undefined)
          .children(
            CardHeader(h, { class: "pb-2" }).children(
              CardTitle(h, {
                class: "text-center text-2xl font-black",
              }).children(label)
            ),
            CardContent(h, { class: "space-y-2" }).children(
              ProgressBar(h, { value: percentage }),
              h.div
                .class("text-muted-foreground flex justify-between text-xs")
                .children(
                  h.span.class("text-green-600").children(String(correct)),
                  h.span.class("text-red-600").children(String(wrong))
                )
            )
          )
      );
  },
});

const SetsPageModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
});

const SetsPageMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
});

const statsByCategory = (progress: QuizProgress) => {
  const categories = new Set<string>();
  for (const id of [...progress.corecte, ...progress.gresite]) {
    categories.add(categoryOf(id));
  }

  const stats: Record<string, CategoryProgress> = {};
  for (const categoria of categories) {
    const { correct, wrong } = categoryStats(progress, categoria);
    stats[categoria] = { correct, wrong };
  }
  return stats;
};

const countByCategory = (questions: readonly StoredCustomQuestion[]) => {
  const counts: Record<string, number> = {};
  for (const question of questions) {
    counts[question.categoria] = (counts[question.categoria] ?? 0) + 1;
  }
  return counts;
};

const categoryGrid = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly stats: Record<string, CategoryProgress>;
    readonly customCounts: Record<string, number>;
    readonly questions: Catego;
    readonly categories: readonly StoredCategory[];
    readonly language: Language;
  }
) =>
  h.div.class("grid grid-cols-2 gap-3 sm:grid-cols-4").children(
    ...options.categories.map((category) => {
      const { id } = category;
      const { correct, wrong } = options.stats[id] ?? {
        correct: 0,
        wrong: 0,
      };
      return SetCard(h, {
        key: id,
        props: {
          category: id,
          label: labelFor(category, options.language),
          total:
            (options.questions[id]?.length ?? 0) +
            (options.customCounts[id] ?? 0),
          correct,
          wrong,
        },
      });
    })
  );

export const SetsPage = Html.component({
  name: "SetsPage",
  model: SetsPageModel,
  message: SetsPageMessage,
  queries: {
    categoria: {
      query: LoadCategoria,
      args: ({ model }) => ({ language: model.language }),
    },
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
    },
    categories: {
      query: Categories,
      args: () => ({}),
    },
    progress: {
      query: Progress,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({ language: currentLanguage() }),
  update: ($, message) =>
    SetsPageMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) => SetsPageMessage.ChangedLanguage({ language }))
      )
    ),
  ],
  view: (h, model) => {
    const stats = statsByCategory(progressOf(h.queries.progress));
    const customCounts = countByCategory(
      customQuestionsOf(h.queries.customQuestions)
    );
    const categories = categoriesOf(h.queries.categories);
    return h.div.class("mx-auto flex max-w-2xl flex-col gap-6").children(
      AsyncResult.match(h.queries.categoria, {
        onInitial: () =>
          h.div
            .class("grid grid-cols-2 gap-3 sm:grid-cols-4")
            .children(
              ...CATEGORY_IDS.map(() =>
                Skeleton(h, { class: "h-24 rounded-xl" })
              )
            ),
        onFailure: () =>
          Card(h).children(
            CardHeader(h).children(
              CardTitle(h).children(
                translate(model.language, "errorPage.heading")
              ),
              CardDescription(h).children(
                translate(model.language, "errorPage.title")
              )
            )
          ),
        onSuccess: ({ value }) =>
          categoryGrid(h, {
            stats,
            customCounts,
            questions: value,
            categories,
            language: model.language,
          }),
      })
    );
  },
});
