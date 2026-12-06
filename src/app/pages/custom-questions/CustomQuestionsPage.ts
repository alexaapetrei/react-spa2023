import { Command, Router, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { cn } from "cn";
import { Schema, Stream } from "effect";

import { selectedCategoryOf } from "@/app/components/drawer/category.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import type { StoredCategory } from "@/lib/db/categories";
import type { Language } from "@/lib/db/types";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { CATEGORY_RAIL_QUERY, categoryRailMatches } from "./CategorySheet.ts";
import { QuestionList } from "./QuestionList.ts";
import { QuestionSheet } from "./QuestionSheet.ts";
import { ZipPanel } from "./ZipPanel.ts";

const CustomQuestionsMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedViewport: { wide: Schema.Boolean },
  RequestedEdit: { id: Schema.String, label: Schema.String },
  RequestedCreate: {},
  SelectedTab: { tab: Schema.Literals(["saved", "transfer"]) },
  ClosedEditSheet: {},
  RevealedEditSheet: { reveal: Schema.Literals(["half", "full"]) },
  CancelledEdit: {},
  SavedQuestion: { id: Schema.String, label: Schema.String },
  SelectedCategory: { id: Schema.String },
  ChangedCategoryReveal: { reveal: Schema.Literals(["half", "full"]) },
  ChangedCategoryView: {
    view: Schema.Literals(["list", "edit"]),
    canSave: Schema.Boolean,
  },
  CommandApplied: {},
  ClosedCategorySheet: {},
});

const CustomQuestionsModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  wide: Schema.Boolean,
  editingId: Schema.NullOr(Schema.String),
  editingLabel: Schema.String,
  editorOpen: Schema.Boolean,
  editorReveal: Schema.Literals(["half", "full"]),
  categoryReveal: Schema.Literals(["half", "full"]),
  categoryView: Schema.Literals(["list", "edit"]),
  tab: Schema.Literals(["saved", "transfer"]),
});

export const CustomQuestionsPage = Html.component({
  name: "CustomQuestionsPage",
  props: Schema.Struct({ category: Schema.optional(Schema.String) }),
  model: CustomQuestionsModel,
  message: CustomQuestionsMessage,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    wide: categoryRailMatches(),
    editingId: null,
    editingLabel: "",
    editorOpen: false,
    editorReveal: "half",
    categoryReveal: "half",
    categoryView: "list",
    tab: "saved",
  }),
  update: ($, message) =>
    CustomQuestionsMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedViewport: ({ wide }) => $.evolve({ wide }),
      RequestedEdit: ({ id, label }) =>
        $.evolve({
          editingId: id,
          editingLabel: label,
          editorOpen: true,
          editorReveal: "half",
        }),
      RequestedCreate: () =>
        $.evolve({ editingId: null, editorOpen: true, editorReveal: "half" }),
      SelectedTab: ({ tab }) => $.evolve({ tab }),
      ClosedEditSheet: () => $.evolve({ editorOpen: false }),
      RevealedEditSheet: ({ reveal }) => $.evolve({ editorReveal: reveal }),
      CancelledEdit: () => $.evolve({ editorOpen: false }),
      SavedQuestion: ({ id, label }) =>
        $.evolve({
          editingId: id,
          editingLabel: label,
          editorOpen: false,
          tab: "saved",
        }),
      SelectedCategory: ({ id }) =>
        $.run(
          Router.patchSearch(
            AppRoute,
            AppRoute.CustomQuestions({ search: { category: id } }),
            { category: id }
          ).pipe(Command.asNoop)
        ),
      ChangedCategoryReveal: ({ reveal }) =>
        $.evolve({ categoryReveal: reveal }),
      ChangedCategoryView: ({ view }) => $.evolve({ categoryView: view }),
      CommandApplied: () => $.model,
      ClosedCategorySheet: () => $.model,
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
    HtmlSubscription.onMediaQuery(CATEGORY_RAIL_QUERY, (wide) =>
      CustomQuestionsMessage.ChangedViewport({ wide })
    ),
  ],
  view: (h, model) => {
    const { language, editingId } = model;
    const categories = categoriesOf(h.queries.categories);
    const loading = h.queries.categories._tag === "Initial";
    const selected = selectedCategoryOf(categories, h.props.category);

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
          RequestedReveal: ({ reveal }) =>
            CustomQuestionsMessage.ChangedCategoryReveal({ reveal }),
          ChangedView: ({ view, canSave }) =>
            CustomQuestionsMessage.ChangedCategoryView({ view, canSave }),
          CommandApplied: () => CustomQuestionsMessage.CommandApplied(),
        },
      });

    const renderLoading = () =>
      h.div
        .class("bg-muted h-48 animate-pulse rounded-xl")
        .attr("data-slot", "page-background")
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

    const tab = (value: "saved" | "transfer", label: string) =>
      h.button
        .class(
          cn(
            "-mb-px border-b-2 px-2 py-2 text-sm font-medium whitespace-nowrap transition-colors",
            model.tab === value
              ? "border-primary text-foreground"
              : "text-muted-foreground hover:text-foreground border-transparent"
          )
        )
        .attr("type", "button")
        .attr("id", `custom-questions-tab-${value}`)
        .attr("role", "tab")
        .attr("aria-selected", model.tab === value ? "true" : "false")
        .attr("aria-controls", `custom-questions-${value}`)
        .on("click", CustomQuestionsMessage.SelectedTab({ tab: value }))
        .children(label);

    const tabRow = () =>
      h.div
        .class("border-border flex items-end gap-1 overflow-x-auto border-b")
        .attr("role", "tablist")
        .attr("aria-label", translate(language, "custom.tabsLabel"))
        .children(
          tab("saved", translate(language, "custom.savedTitle")),
          tab("transfer", translate(language, "custom.importExport"))
        );

    const panels = (category: StoredCategory | undefined) =>
      h.div
        .class("flex min-w-0 flex-col gap-6")
        .attr("data-slot", "page-background")
        .children(
          tabRow(),
          h.div
            .attr("id", "custom-questions-saved")
            .attr("role", "tabpanel")
            .attr("aria-labelledby", "custom-questions-tab-saved")
            .attr("hidden", model.tab === "saved" ? undefined : "")
            .children(
              category === undefined
                ? renderNoCategories()
                : QuestionList(h, {
                    key: "list",
                    props: { category: category.id },
                    onEmit: {
                      RequestedCreate: () =>
                        CustomQuestionsMessage.RequestedCreate(),
                      RequestedEdit: ({ id, label }) =>
                        CustomQuestionsMessage.RequestedEdit({ id, label }),
                    },
                  })
            ),
          h.div
            .attr("id", "custom-questions-transfer")
            .attr("role", "tabpanel")
            .attr("aria-labelledby", "custom-questions-tab-transfer")
            .attr("hidden", model.tab === "transfer" ? undefined : "")
            .children(ZipPanel(h, { key: "zip" }))
        );

    const renderWorkspace = () => {
      if (selected === undefined) {
        return panels(undefined);
      }
      return h.div
        .class("grid gap-8 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]")
        .attr("data-category-view", model.categoryReveal)
        .attr("data-category-panel-view", model.categoryView)
        .children(
          h.aside
            .class(
              "border-border/60 hidden lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:gap-4 lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:pr-6"
            )
            .attr("data-slot", "category-rail")
            .attr("aria-label", translate(language, "categories.title"))
            .attr("tabindex", "0")
            .children(
              categoryRailMatches()
                ? categoryManager("categories-rail")
                : undefined
            ),
          panels(selected)
        );
    };

    const renderBody = () => {
      if (loading) {
        return renderLoading();
      }
      return renderWorkspace();
    };

    return h.div
      .class("mx-auto flex max-w-6xl flex-col gap-8")
      .attr("data-slot", "custom-questions-page")
      .children(
        renderBody(),
        selected === undefined
          ? undefined
          : QuestionSheet(h, {
              key: "question-sheet",
              props: {
                open: model.editorOpen,
                reveal: model.editorReveal,
                questionId: editingId ?? "",
                label: model.editingLabel,
                category: selected.id,
              },
              onEmit: {
                RequestedClose: () => CustomQuestionsMessage.ClosedEditSheet(),
                RequestedReveal: ({ reveal }) =>
                  CustomQuestionsMessage.RevealedEditSheet({ reveal }),
                Saved: ({ id, label }) =>
                  CustomQuestionsMessage.SavedQuestion({ id, label }),
                Cancelled: () => CustomQuestionsMessage.CancelledEdit(),
              },
            })
      );
  },
});

export { CategoryPanel as RemovedCategories } from "./CategoryPanel.ts";
