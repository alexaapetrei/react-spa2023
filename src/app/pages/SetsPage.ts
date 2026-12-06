import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { MoreVertical, Plus } from "@lucide/icons";
import { Effect, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";

import { ConfirmDialog } from "@/app/components/ConfirmDialog.ts";
import { NewCategoryDialog } from "@/app/components/NewCategoryDialog.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { Progress, progressOf } from "@/app/queries/Progress.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Progress as ProgressBar } from "@/app/ui/progress.ts";
import { Skeleton } from "@/app/ui/skeleton.ts";
import { CATEGORY_IDS } from "@/lib/categories";
import type { StoredCategory } from "@/lib/db/categories";
import { labelFor } from "@/lib/db/categories";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { hideCategory } from "@/lib/db/hidden-categories";
import { categoryOfProgress, categoryStats } from "@/lib/db/progress";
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
  builtIn: Schema.Boolean,
  menuOpen: Schema.Boolean,
  actionsLabel: Schema.String,
  removeLabel: Schema.String,
});

const SetCardEvents = UiSchema.TaggedEnum({
  ToggledMenu: {},
  RequestedRemove: {},
});

const SetCardMessage = UiSchema.TaggedEnum({
  ToggledMenu: {},
  RequestedRemove: {},
});

const SetCard = Html.component({
  name: "SetCard",
  props: SetCardProps,
  model: Schema.Struct({}),
  message: SetCardMessage,
  events: SetCardEvents,
}).make({
  init: () => ({}),
  update: ($, message) =>
    SetCardMessage.match(message, {
      ToggledMenu: () => $.emit(SetCardEvents.ToggledMenu()),
      RequestedRemove: () => $.emit(SetCardEvents.RequestedRemove()),
    }),
  view: (h) => {
    const {
      category,
      label,
      total,
      correct,
      wrong,
      builtIn,
      menuOpen,
      actionsLabel,
      removeLabel,
    } = h.props;
    const answered = correct + wrong;
    const percentage = total > 0 ? (answered / total) * 100 : 0;

    return h.div
      .class("relative")
      .attrs({ "data-category": category, "data-slot": "set-card" })
      .children(
        h.a
          .attr(
            "href",
            AppRoute.Categoria.href({
              params: { categoria: category, nr: String(answered) },
            })
          )
          .children(
            Card(h, {
              class:
                "hover:bg-accent/50 h-24 cursor-pointer justify-between gap-1 transition-colors [--card-spacing:--spacing(3)]",
            })
              .attr("data-empty", total === 0 ? "true" : undefined)
              .children(
                CardHeader(h, { class: "px-4" }).children(
                  CardTitle(h, {
                    class: `line-clamp-2 text-base leading-tight font-semibold break-words${builtIn ? " pr-6" : ""}`,
                  }).children(label)
                ),
                CardContent(h, { class: "space-y-1 px-4" }).children(
                  ProgressBar(h, { value: percentage }),
                  h.div
                    .class(
                      "text-muted-foreground flex items-center justify-between gap-2 text-xs"
                    )
                    .children(
                      h.span
                        .class("flex items-center gap-3")
                        .children(
                          h.span
                            .class("text-green-600 tabular-nums")
                            .children(String(correct)),
                          h.span
                            .class("text-red-600 tabular-nums")
                            .children(String(wrong))
                        ),
                      h.span
                        .class("tabular-nums")
                        .children(`${Math.round(percentage)}%`)
                    )
                )
              )
          ),
        builtIn
          ? h.div.class("absolute top-1 right-1").children(
              Button(h, {
                variant: "ghost",
                size: "icon-xs",
                onPress: SetCardMessage.ToggledMenu(),
              })
                .attr("aria-label", actionsLabel)
                .attr("aria-haspopup", "menu")
                .attr("aria-expanded", menuOpen ? "true" : "false")
                .children(Icon(h, { icon: MoreVertical })),
              menuOpen
                ? h.div
                    .class(
                      "bg-popover text-popover-foreground absolute top-7 right-0 z-20 min-w-44 rounded-lg border p-1 shadow-md"
                    )
                    .attr("role", "menu")
                    .children(
                      Button(h, {
                        variant: "ghost",
                        size: "sm",
                        class: "w-full justify-start",
                        onPress: SetCardMessage.RequestedRemove(),
                      })
                        .attr("role", "menuitem")
                        .children(removeLabel)
                    )
                : undefined
            )
          : undefined
      );
  },
});

const SetsPageModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  openMenu: Schema.NullOr(Schema.String),
  pendingRemove: Schema.NullOr(Schema.String),
  creating: Schema.Boolean,
});

const SetsPageMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ToggledMenu: { id: Schema.String },
  ClosedMenu: {},
  RequestedRemove: { id: Schema.String },
  CancelledRemove: {},
  ConfirmedRemove: {},
  OpenedCreate: {},
  ClosedCreate: {},
});

class HideBuiltInCategory extends Command.Service<HideBuiltInCategory>()(
  "categories/HideBuiltInCategory",
  { args: { id: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildHiddenCategoryWriter() {
      const store = yield* Effect.serviceOption(UserStore);
      return ({ id }: { readonly id: string }) =>
        store._tag === "Some"
          ? Effect.sync(() => {
              hideCategory(id, store.value);
            })
          : Effect.void;
    })
  );
}

const statsByCategory = (progress: QuizProgress) => {
  const categories = new Set<string>();
  for (const id of [...progress.corecte, ...progress.gresite]) {
    categories.add(categoryOfProgress(progress, id));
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
    readonly openMenu: string | null;
    readonly onToggleMenu: (id: string) => Msg;
    readonly onRemove: (id: string) => Msg;
  }
) =>
  h.div.class("grid grid-cols-1 gap-3 sm:grid-cols-2").children(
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
          builtIn: category.builtIn,
          menuOpen: options.openMenu === id,
          actionsLabel: translate(options.language, "removed.actions"),
          removeLabel: translate(options.language, "removed.removeAction"),
        },
        onEmit: {
          ToggledMenu: () => options.onToggleMenu(id),
          RequestedRemove: () => options.onRemove(id),
        },
      });
    })
  );

const emptySetsCard = <Msg>(h: Html.H<Msg>, language: Language) =>
  Card(h)
    .attr("data-empty-sets", "true")
    .children(
      CardHeader(h).children(
        CardTitle(h, { class: "text-base" }).children(
          translate(language, "sets.emptyTitle")
        ),
        CardDescription(h).children(
          translate(language, "sets.emptyDescription")
        )
      ),
      CardContent(h).children(
        h.a
          .class(buttonVariants())
          .attr("href", AppRoute.CustomQuestions.href({}))
          .children(translate(language, "sets.emptyAction"))
      )
    );

const SetsPageBase = Html.component({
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
  init: () => ({
    language: currentLanguage(),
    openMenu: null,
    pendingRemove: null,
    creating: false,
  }),
  update: ($, message) =>
    SetsPageMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ToggledMenu: ({ id }) =>
        $.evolve({
          openMenu: $.model.openMenu === id ? null : id,
        }),
      ClosedMenu: () => $.evolve({ openMenu: null }),
      RequestedRemove: ({ id }) =>
        $.evolve({ openMenu: null, pendingRemove: id }),
      CancelledRemove: () => $.evolve({ pendingRemove: null }),
      ConfirmedRemove: () => {
        const id = $.model.pendingRemove;
        return id === null
          ? $.model
          : $.evolve({ pendingRemove: null }).run(
              HideBuiltInCategory.make({ id })
            );
      },
      OpenedCreate: () => $.evolve({ creating: true }),
      ClosedCreate: () => $.evolve({ creating: false }),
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
    const pending =
      model.pendingRemove === null
        ? undefined
        : categories.find((category) => category.id === model.pendingRemove);
    const createTile = () =>
      Button(h, {
        variant: "outline",
        class:
          "hover:bg-muted/60 h-24 w-full flex-col gap-1 border-2 border-dashed text-base whitespace-normal",
        onPress: SetsPageMessage.OpenedCreate(),
      }).children(
        Icon(h, { icon: Plus, class: "size-6" }),
        h.span
          .class("text-base font-semibold")
          .children(translate(model.language, "categories.new")),
        h.span
          .class("text-muted-foreground text-xs font-normal")
          .children(translate(model.language, "categories.createHint"))
      );

    return h.div.class("mx-auto flex max-w-2xl flex-col gap-6").children(
      createTile(),
      AsyncResult.match(h.queries.categoria, {
        onInitial: () =>
          h.div
            .class("grid grid-cols-1 gap-3 sm:grid-cols-2")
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
          h.queries.categories._tag === "Success" && categories.length === 0
            ? emptySetsCard(h, model.language)
            : categoryGrid(h, {
                stats,
                customCounts,
                questions: value,
                categories,
                language: model.language,
                openMenu: model.openMenu,
                onToggleMenu: (id) => SetsPageMessage.ToggledMenu({ id }),
                onRemove: (id) => SetsPageMessage.RequestedRemove({ id }),
              }),
      }),
      ConfirmDialog(h, {
        key: "confirm-remove-set",
        open: model.pendingRemove !== null && pending !== undefined,
        title: translate(model.language, "removed.removeTitle"),
        description:
          pending === undefined
            ? undefined
            : translate(model.language, "removed.removeDescription", {
                category: labelFor(pending, model.language),
                questions: String(customCounts[pending.id] ?? 0),
              }),
        cancelLabel: translate(model.language, "common.cancel"),
        confirmLabel: translate(model.language, "removed.removeAction"),
        onConfirm: SetsPageMessage.ConfirmedRemove(),
        onClose: SetsPageMessage.CancelledRemove(),
      }),
      NewCategoryDialog(h, {
        key: "new-category",
        props: { open: model.creating },
        onEmit: {
          Closed: () => SetsPageMessage.ClosedCreate(),
        },
      })
    );
  },
});

export const SetsPage = Component.provide(SetsPageBase, [
  HideBuiltInCategory.layer,
]);
