import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema, Stream } from "effect";

import {
  Categories,
  categoriesOf,
  hiddenCategoriesOf,
} from "@/app/queries/Categories.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { Button } from "@/app/ui/button.ts";
import { labelFor } from "@/lib/db/categories";
import { restoreCategory } from "@/lib/db/hidden-categories";
import type { Language } from "@/lib/db/types";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { QuestionForm } from "./QuestionForm.ts";
import { QuestionList } from "./QuestionList.ts";
import { ZipPanel } from "./ZipPanel.ts";

const RemovedCategoriesModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
});

const RemovedCategoriesMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedRestore: { id: Schema.String },
});

class RestoreHiddenCategory extends Command.Service<RestoreHiddenCategory>()(
  "categories/RestoreHiddenCategoryFromList",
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

const RemovedCategoriesBase = Html.component({
  name: "RemovedCategories",
  model: RemovedCategoriesModel,
  message: RemovedCategoriesMessage,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({ language: currentLanguage() }),
  update: ($, message) =>
    RemovedCategoriesMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedRestore: ({ id }) =>
        $.run(RestoreHiddenCategory.make({ id })),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          RemovedCategoriesMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const hidden = hiddenCategoriesOf(h.queries.categories);
    if (hidden.length === 0) {
      return h.div.class("contents");
    }
    return h.section
      .class("border-border/60 flex flex-col gap-3 border-t pt-5")
      .attr("data-slot", "removed-categories")
      .children(
        h.div.children(
          h.h2
            .class("text-base font-semibold")
            .children(translate(model.language, "removed.title")),
          h.p
            .class("text-muted-foreground text-sm")
            .children(translate(model.language, "removed.description"))
        ),
        h.ul.class("divide-border/60 flex flex-col divide-y").children(
          ...hidden.map((category) =>
            h.li
              .class("flex items-center justify-between gap-3 py-2")
              .attr("data-removed-category", category.id)
              .children(
                h.span
                  .class("font-medium")
                  .children(labelFor(category, model.language)),
                Button(h, {
                  variant: "outline",
                  size: "sm",
                  onPress: RemovedCategoriesMessage.RequestedRestore({
                    id: category.id,
                  }),
                }).children(translate(model.language, "removed.restore"))
              )
          )
        )
      );
  },
});

export const RemovedCategories = Component.provide(RemovedCategoriesBase, [
  RestoreHiddenCategory.layer,
]);

const CustomQuestionsMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedEdit: { id: Schema.String },
  CancelledEdit: {},
  SavedQuestion: {},
});

const CustomQuestionsModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  editingId: Schema.NullOr(Schema.String),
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
  init: () => ({ language: currentLanguage(), editingId: null }),
  update: ($, message) =>
    CustomQuestionsMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedEdit: ({ id }) => $.evolve({ editingId: id }),
      CancelledEdit: () => $.evolve({ editingId: null }),
      SavedQuestion: () => $.evolve({ editingId: null }),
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
    const requestedCategory = h.props.category?.trim().toLowerCase();
    const initialCategory =
      requestedCategory === undefined || requestedCategory.length === 0
        ? undefined
        : categoriesOf(h.queries.categories).some(
              (category) => category.id === requestedCategory
            )
          ? requestedCategory
          : undefined;
    const formKey = editingId ?? `new-${initialCategory ?? "default"}`;

    return h.div.class("mx-auto flex max-w-6xl flex-col gap-6").children(
      h.header
        .class("flex flex-wrap items-end justify-between gap-3")
        .children(
          h.div.children(
            h.h1
              .class("text-2xl font-semibold tracking-tight")
              .children(translate(language, "custom.title")),
            h.p
              .class("text-muted-foreground text-sm")
              .children(translate(language, "custom.subtitle"))
          )
        ),
      ZipPanel(h, { key: "zip" }),
      CategoryPanel(h, { key: "categories" }),
      RemovedCategories(h, { key: "removed-categories" }),
      h.div
        .class("grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]")
        .children(
          QuestionForm(h, {
            key: formKey,
            props: {
              questionId: editingId ?? undefined,
              initialCategory:
                editingId === null ? initialCategory : undefined,
            },
            onEmit: {
              Saved: () => CustomQuestionsMessage.SavedQuestion(),
              Cancelled: () => CustomQuestionsMessage.CancelledEdit(),
            },
          }),
          QuestionList(h, {
            key: "list",
            onEmit: {
              RequestedEdit: ({ id }) =>
                CustomQuestionsMessage.RequestedEdit({ id }),
            },
          })
        )
    );
  },
});
