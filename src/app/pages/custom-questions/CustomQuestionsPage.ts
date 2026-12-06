import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema, Stream } from "effect";

import { selectedCategoryOf } from "@/app/components/drawer/category.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import type { StoredCategory } from "@/lib/db/categories";
import type { Language } from "@/lib/db/types";
import { LANGUAGES } from "@/lib/db/types";

import { QuestionList } from "./QuestionList.ts";
import { QuestionSheet } from "./QuestionSheet.ts";

const CustomQuestionsMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedEdit: { id: Schema.String, label: Schema.String },
  RequestedCreate: {},
  ClosedEditSheet: {},
  RevealedEditSheet: { reveal: Schema.Literals(["half", "full"]) },
  CancelledEdit: {},
  SavedQuestion: { id: Schema.String, label: Schema.String },
});

const CustomQuestionsModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  editingId: Schema.NullOr(Schema.String),
  editingLabel: Schema.String,
  editorOpen: Schema.Boolean,
  editorReveal: Schema.Literals(["half", "full"]),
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
      RequestedCreate: () =>
        $.evolve({ editingId: null, editorOpen: true, editorReveal: "half" }),
      ClosedEditSheet: () => $.evolve({ editorOpen: false }),
      RevealedEditSheet: ({ reveal }) => $.evolve({ editorReveal: reveal }),
      CancelledEdit: () => $.evolve({ editorOpen: false }),
      SavedQuestion: ({ id, label }) =>
        $.evolve({
          editingId: id,
          editingLabel: label,
          editorOpen: false,
        }),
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
            )
        );

    const panels = (category: StoredCategory | undefined) =>
      h.div
        .class("flex min-w-0 flex-col gap-6")
        .attr("data-slot", "page-background")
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
        );

    const renderWorkspace = () => panels(selected);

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
