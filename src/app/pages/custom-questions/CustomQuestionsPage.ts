import { Command, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema, Stream } from "effect";

import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { labelFor } from "@/lib/db/categories";
import type { Language } from "@/lib/db/types";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { CategorySheet } from "./CategorySheet.ts";
import { categoryQuestionCount, customQuestionCounts } from "./counts.ts";
import { QuestionForm } from "./QuestionForm.ts";
import { QuestionList } from "./QuestionList.ts";
import { ZipPanel } from "./ZipPanel.ts";

const CustomQuestionsMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedEdit: { id: Schema.String },
  CancelledEdit: {},
  SavedQuestion: {},
  SelectedCategory: { id: Schema.String },
  CategoriesLoaded: { ids: Schema.Array(Schema.String) },
  OpenedCategorySheet: {},
  ClosedCategorySheet: {},
});

const CustomQuestionsModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  editingId: Schema.NullOr(Schema.String),
  selectedCategory: Schema.NullOr(Schema.String),
  sheetOpen: Schema.Boolean,
});

const normalizeId = (id: string | undefined): string | undefined => {
  const normalized = id?.trim().toLowerCase();
  return normalized === undefined || normalized.length === 0
    ? undefined
    : normalized;
};

export const CustomQuestionsPage = Html.component({
  name: "CustomQuestionsPage",
  props: Schema.Struct({ category: Schema.optional(Schema.String) }),
  model: CustomQuestionsModel,
  message: CustomQuestionsMessage,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
      onChange: (result) =>
        result._tag === "Success"
          ? CustomQuestionsMessage.CategoriesLoaded({
              ids: result.value.visible.map((category) => category.id),
            })
          : undefined,
    },
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    editingId: null,
    selectedCategory: null,
    sheetOpen: false,
  }),
  update: ($, message) =>
    CustomQuestionsMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedEdit: ({ id }) => $.evolve({ editingId: id }),
      CancelledEdit: () => $.evolve({ editingId: null }),
      SavedQuestion: () => $.evolve({ editingId: null }),
      SelectedCategory: ({ id }) =>
        $.evolve({ selectedCategory: id, sheetOpen: false }).run(
          Router.patchSearch(
            AppRoute,
            AppRoute.CustomQuestions({ search: { category: id } }),
            { category: id }
          ).pipe(Command.asNoop)
        ),
      CategoriesLoaded: ({ ids }) => {
        const current = $.model.selectedCategory;
        if (current !== null && ids.includes(current)) {
          return $.model;
        }
        const requested = normalizeId($.props.category);
        const next =
          requested !== undefined && ids.includes(requested)
            ? requested
            : (ids[0] ?? null);
        return $.evolve({ selectedCategory: next });
      },
      OpenedCategorySheet: () => $.evolve({ sheetOpen: true }),
      ClosedCategorySheet: () => $.evolve({ sheetOpen: false }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language: Language) =>
          CustomQuestionsMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language, editingId } = model;
    const categories = categoriesOf(h.queries.categories);
    const loading = h.queries.categories._tag === "Initial";
    const selected = categories.find(
      (category) => category.id === model.selectedCategory
    );
    const customCounts = customQuestionCounts(
      customQuestionsOf(h.queries.customQuestions)
    );
    const selectedCount =
      selected === undefined
        ? 0
        : categoryQuestionCount(selected.id, customCounts);

    const categoryManager = (key: string) =>
      CategoryPanel(h, {
        key,
        props: {
          selected: selected?.id,
          variant: "rail" as const,
        },
        onEmit: {
          Selected: ({ id }) => CustomQuestionsMessage.SelectedCategory({ id }),
          RequestedClose: () => CustomQuestionsMessage.ClosedCategorySheet(),
        },
      });

    const renderLoading = () =>
      h.div
        .class("bg-muted h-48 animate-pulse rounded-xl")
        .attr("aria-hidden", "true");

    const renderNoCategories = () =>
      h.section
        .class("flex max-w-xl flex-col gap-4")
        .attr("data-slot", "no-categories")
        .children(
          h.div
            .class("flex flex-col gap-1")
            .children(
              h.h2
                .class("text-base font-semibold")
                .children(translate(language, "sets.emptyTitle")),
              h.p
                .class("text-muted-foreground text-sm")
                .children(translate(language, "sets.emptyDescription"))
            ),
          categoryManager("categories-empty")
        );

    const renderWorkspace = () => {
      if (selected === undefined) {
        return h.div.class("contents");
      }
      return h.div
        .class("grid gap-8 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]")
        .children(
          h.aside
            .class(
              "border-border/60 hidden lg:flex lg:flex-col lg:gap-4 lg:border-r lg:pr-6"
            )
            .attr("data-slot", "category-rail")
            .children(categoryManager("categories-rail")),
          h.div.class("flex min-w-0 flex-col gap-8").children(
            QuestionForm(h, {
              key: editingId ?? "new",
              props: {
                questionId: editingId ?? undefined,
                category: selected.id,
              },
              onEmit: {
                Saved: () => CustomQuestionsMessage.SavedQuestion(),
                Cancelled: () => CustomQuestionsMessage.CancelledEdit(),
              },
            }),
            h.section.class("border-border/60 border-t pt-8").children(
              QuestionList(h, {
                key: "list",
                props: { category: selected.id },
                onEmit: {
                  RequestedEdit: ({ id }) =>
                    CustomQuestionsMessage.RequestedEdit({ id }),
                },
              })
            )
          )
        );
    };

    const renderBody = () => {
      if (loading) {
        return renderLoading();
      }
      if (categories.length === 0) {
        return renderNoCategories();
      }
      return renderWorkspace();
    };

    return h.div
      .class("mx-auto flex max-w-6xl flex-col gap-8 pt-[72px] lg:pt-0")
      .attr("data-slot", "custom-questions-page")
      .children(
        h.header
          .class("flex flex-wrap items-start justify-between gap-4")
          .children(
            h.div
              .class("flex flex-col gap-1")
              .children(
                h.h1
                  .class("text-2xl font-semibold tracking-tight")
                  .children(translate(language, "custom.title")),
                h.p
                  .class("text-muted-foreground text-sm")
                  .children(translate(language, "custom.subtitle"))
              ),
            h.div
              .class("hidden w-full flex-col gap-2 sm:w-auto lg:flex")
              .children(ZipPanel(h, { key: "zip" }))
          ),
        renderBody(),
        CategorySheet(h, {
          key: "category-sheet",
          props: {
            open: model.sheetOpen,
            selected: selected?.id,
            label:
              selected === undefined
                ? translate(language, "categories.title")
                : labelFor(selected, language),
            count: selectedCount,
          },
          onEmit: {
            RequestedOpen: () => CustomQuestionsMessage.OpenedCategorySheet(),
            RequestedClose: () => CustomQuestionsMessage.ClosedCategorySheet(),
            Selected: ({ id }) =>
              CustomQuestionsMessage.SelectedCategory({ id }),
          },
        })
      );
  },
});

export { CategoryPanel as RemovedCategories } from "./CategoryPanel.ts";
