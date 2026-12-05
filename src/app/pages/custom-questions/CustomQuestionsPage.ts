import { Command, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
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
import { QuestionForm } from "./QuestionForm.ts";
import { QuestionList } from "./QuestionList.ts";
import { QuestionSheet } from "./QuestionSheet.ts";
import { ZipPanel } from "./ZipPanel.ts";

const CustomQuestionsMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedEdit: { id: Schema.String, label: Schema.String },
  SelectedTab: { tab: Schema.Literals(["form", "saved", "transfer"]) },
  ClosedEditSheet: {},
  RevealedEditSheet: { reveal: Schema.Literals(["half", "full"]) },
  CancelledEdit: {},
  SavedQuestion: { id: Schema.String, label: Schema.String },
  CreatedQuestion: {},
  SelectedCategory: { id: Schema.String },
  ClosedCategorySheet: {},
});

const CustomQuestionsModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  editingId: Schema.NullOr(Schema.String),
  editingLabel: Schema.String,
  editorOpen: Schema.Boolean,
  editorReveal: Schema.Literals(["half", "full"]),
  tab: Schema.Literals(["form", "saved", "transfer"]),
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
    editingId: null,
    editingLabel: "",
    editorOpen: false,
    editorReveal: "half",
    tab: "form",
  }),
  update: ($, message) =>
    CustomQuestionsMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedEdit: ({ id, label }) =>
        $.evolve({
          editingId: id,
          editingLabel: label,
          editorOpen: true,
          editorReveal: "half",
        }),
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
      CreatedQuestion: () => $.evolve({ tab: "saved" }),
      SelectedCategory: ({ id }) =>
        $.run(
          Router.patchSearch(
            AppRoute,
            AppRoute.CustomQuestions({ search: { category: id } }),
            { category: id }
          ).pipe(Command.asNoop)
        ),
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

    const tab = (value: "form" | "saved" | "transfer", label: string) =>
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
          tab("form", translate(language, "custom.newQuestion")),
          tab("saved", translate(language, "custom.savedTitle")),
          tab("transfer", translate(language, "custom.importExport"))
        );

    const panels = (category: StoredCategory | undefined) =>
      h.div.class("flex min-w-0 flex-col gap-6").children(
        tabRow(),
        h.div
          .attr("id", "custom-questions-form")
          .attr("role", "tabpanel")
          .attr("aria-labelledby", "custom-questions-tab-form")
          .attr("hidden", model.tab === "form" ? undefined : "")
          .children(
            category === undefined
              ? renderNoCategories()
              : QuestionForm(h, {
                  key: "new",
                  props: {
                    category: category.id,
                  },
                  onEmit: {
                    Saved: () => CustomQuestionsMessage.CreatedQuestion(),
                    Cancelled: () => CustomQuestionsMessage.CancelledEdit(),
                  },
                })
          ),
        h.div
          .attr("id", "custom-questions-saved")
          .attr("role", "tabpanel")
          .attr("aria-labelledby", "custom-questions-tab-saved")
          .attr("hidden", model.tab === "saved" ? undefined : "")
          .children(
            category === undefined
              ? undefined
              : QuestionList(h, {
                  key: "list",
                  props: { category: category.id },
                  onEmit: {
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
        .children(
          h.aside
            .class(
              "border-border/60 hidden lg:flex lg:flex-col lg:gap-4 lg:border-r lg:pr-6"
            )
            .attr("data-slot", "category-rail")
            .children(categoryManager("categories-rail")),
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
