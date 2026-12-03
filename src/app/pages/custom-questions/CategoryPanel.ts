import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Trash2, Pencil } from "@lucide/icons";
import { Effect, Schema, Stream } from "effect";

import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  I18n,
  currentLanguage,
  languageLabels,
  translate,
} from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import type { UserDataShape } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Input } from "@/app/ui/input.ts";
import { labelClass } from "@/app/ui/label.ts";
import { labelFor } from "@/lib/db/categories";
import type { CategoryDeleteCounts } from "@/lib/db/category-delete";
import { addCategory, renameCategory } from "@/lib/db/category-write";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import {
  DeleteCategoryDialog,
  isEmptyCategory,
} from "./DeleteCategoryDialog.ts";

const SLIDE_MAX = 100;

const emptyLabels = (): Record<Language, string> => ({
  ro: "",
  en: "",
  de: "",
  hu: "",
});

const CategoryPanelArgs = Schema.Struct({
  ro: Schema.String,
  en: Schema.String,
  de: Schema.String,
  hu: Schema.String,
});

const CategoryCounts = Schema.Struct({
  questions: Schema.Number,
  answered: Schema.Number,
  attempts: Schema.Number,
});

const CategoryPanelMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  UpdatedLabel: {
    language: Schema.Literals(LANGUAGES),
    value: Schema.String,
  },
  Submitted: {},
  Saved: {},
  Failed: {},
  RequestedEdit: { id: Schema.String, labels: CategoryPanelArgs },
  CancelledEdit: {},
  OpenedDelete: { id: Schema.String },
  LoadedCounts: {
    id: Schema.String,
    questions: Schema.Number,
    answered: Schema.Number,
    attempts: Schema.Number,
  },
  CountsFailed: {},
  ClosedDelete: {},
  MovedSlide: { value: Schema.Number },
  ReleasedSlide: { value: Schema.Number },
  ConfirmedDelete: {},
  Deleted: {},
  DeleteFailed: {},
});

const CategoryPanelModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  labels: Schema.Struct({
    ro: Schema.String,
    en: Schema.String,
    de: Schema.String,
    hu: Schema.String,
  }),
  status: Schema.Literals([
    "idle",
    "saving",
    "saved",
    "edited",
    "error",
    "deleted",
    "deleteError",
  ]),
  editingId: Schema.NullOr(Schema.String),
  pendingDelete: Schema.NullOr(Schema.String),
  counts: Schema.NullOr(CategoryCounts),
  slide: Schema.Number,
  armed: Schema.Boolean,
});

const CategoryCommandArgs = Schema.Struct({
  action: Schema.Literals(["save", "rename", "counts", "delete"]),
  labels: Schema.optionalKey(CategoryPanelArgs),
  id: Schema.optionalKey(Schema.String),
});

const readCounts = (
  userData: UserDataShape,
  id: string
): Effect.Effect<CategoryDeleteCounts> => {
  const read = userData.categoryDeleteCounts;
  return read === undefined
    ? Effect.die(new Error("Category deletion is unavailable."))
    : read(id);
};

const removeCategory = (
  userData: UserDataShape,
  id: string
): Effect.Effect<CategoryDeleteCounts> => {
  const remove = userData.deleteCategory;
  return remove === undefined
    ? Effect.die(new Error("Category deletion is unavailable."))
    : remove(id);
};

class CategoryCommand extends Command.Service<CategoryCommand>()(
  "categories/CategoryCommand",
  {
    args: CategoryCommandArgs,
    success: CategoryPanelMessage,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildCategoryCommand() {
      const store = yield* UserStore;
      const userData = yield* UserData;
      return (
        args: typeof CategoryCommandArgs.Type
      ): Effect.Effect<typeof CategoryPanelMessage.Type> => {
        if (args.action === "save" || args.action === "rename") {
          const { labels, id } = args;
          if (labels === undefined || (args.action === "rename" && id === undefined)) {
            return Effect.succeed(CategoryPanelMessage.Failed());
          }
          return Effect.try({
            try: () =>
              args.action === "rename"
                ? renameCategory(id as string, labels, store)
                : addCategory(labels, store),
            catch: (cause) => cause,
          }).pipe(
            Effect.match({
              onFailure: () => CategoryPanelMessage.Failed(),
              onSuccess: (result) =>
                args.action === "rename" && result === undefined
                  ? CategoryPanelMessage.Failed()
                  : CategoryPanelMessage.Saved(),
            })
          );
        }
        const { id } = args;
        if (id === undefined) {
          return Effect.succeed(
            args.action === "counts"
              ? CategoryPanelMessage.CountsFailed()
              : CategoryPanelMessage.DeleteFailed()
          );
        }
        if (args.action === "counts") {
          return readCounts(userData, id).pipe(
            Effect.match({
              onFailure: () => CategoryPanelMessage.CountsFailed(),
              onSuccess: (counts) =>
                CategoryPanelMessage.LoadedCounts({ id, ...counts }),
            })
          );
        }
        return removeCategory(userData, id).pipe(
          Effect.match({
            onFailure: () => CategoryPanelMessage.DeleteFailed(),
            onSuccess: () => CategoryPanelMessage.Deleted(),
          })
        );
      };
    })
  );
}

const CategoryPanelBase = Html.component({
  name: "CategoryPanel",
  model: CategoryPanelModel,
  message: CategoryPanelMessage,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    labels: emptyLabels(),
    status: "idle",
    pendingDelete: null,
    counts: null,
    slide: 0,
    armed: false,
    editingId: null,
  }),
  update: ($, message) =>
    CategoryPanelMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      UpdatedLabel: ({ language, value }) =>
        $.evolve({
          labels: { ...$.model.labels, [language]: value },
          status: "idle",
        }),
      Submitted: () => {
        const hasLabel = LANGUAGES.some(
          (language) => $.model.labels[language].trim().length > 0
        );
        if (!hasLabel || $.model.status === "saving") {
          return $.evolve({ status: "idle" });
        }
        const editingId = $.model.editingId;
        return $.evolve({ status: "saving" }).run(
          CategoryCommand.make(
            editingId === null
              ? { action: "save", labels: $.model.labels }
              : { action: "rename", id: editingId, labels: $.model.labels }
          )
        );
      },
      Saved: () =>
        $.evolve({
          labels: emptyLabels(),
          editingId: null,
          status: $.model.editingId === null ? "saved" : "edited",
        }),
      Failed: () => $.evolve({ status: "error" }),
      RequestedEdit: ({ id, labels }) =>
        $.evolve({
          editingId: id,
          labels: {
            ro: labels.ro,
            en: labels.en,
            de: labels.de,
            hu: labels.hu,
          },
          status: "idle",
        }),
      CancelledEdit: () =>
        $.evolve({
          editingId: null,
          labels: emptyLabels(),
          status: "idle",
        }),
      OpenedDelete: ({ id }) =>
        $.evolve({ status: "idle" }).run(
          CategoryCommand.make({ action: "counts", id })
        ),
      LoadedCounts: ({ id, questions, answered, attempts }) =>
        $.evolve({
          pendingDelete: id,
          counts: { questions, answered, attempts },
          slide: 0,
          armed: false,
        }),
      CountsFailed: () =>
        $.evolve({ pendingDelete: null, counts: null, status: "deleteError" }),
      ClosedDelete: () =>
        $.evolve({ pendingDelete: null, counts: null, slide: 0, armed: false }),
      MovedSlide: ({ value }) =>
        $.evolve({ slide: value, armed: value >= SLIDE_MAX }),
      ReleasedSlide: ({ value }) =>
        value >= SLIDE_MAX
          ? $.evolve({ slide: SLIDE_MAX, armed: true })
          : $.evolve({ slide: 0, armed: false }),
      ConfirmedDelete: () => {
        const { pendingDelete, counts, armed } = $.model;
        if (pendingDelete === null || counts === null) {
          return $.model;
        }
        if (!isEmptyCategory(counts) && !armed) {
          return $.model;
        }
        return $.evolve({ status: "idle" }).run(
          CategoryCommand.make({ action: "delete", id: pendingDelete })
        );
      },
      Deleted: () =>
        $.evolve({
          status: "deleted",
          pendingDelete: null,
          counts: null,
          slide: 0,
          armed: false,
        }),
      DeleteFailed: () => $.evolve({ status: "deleteError" }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          CategoryPanelMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const t = (key: string, vars?: Record<string, string>): string =>
      translate(model.language, key, vars);
    const customCategories = categoriesOf(h.queries.categories).filter(
      (category) => !category.builtIn
    );
    const pending =
      model.pendingDelete === null
        ? undefined
        : customCategories.find(
            (category) => category.id === model.pendingDelete
          );
    const renderStatus = () => {
      if (model.status === "saved") {
        return h.p
          .class("text-sm text-green-600")
          .attr("role", "status")
          .children(t("categories.added"));
      }
      if (model.status === "edited") {
        return h.p
          .class("text-sm text-green-600")
          .attr("role", "status")
          .children(t("categories.edited"));
      }
      if (model.status === "deleted") {
        return h.p
          .class("text-sm text-green-600")
          .attr("role", "status")
          .children(t("categories.deleted"));
      }
      if (model.status === "deleteError") {
        return h.p
          .class("text-destructive text-sm")
          .attr("role", "alert")
          .children(t("categories.deleteFailed"));
      }
      if (model.status === "error") {
        return h.p
          .class("text-destructive text-sm")
          .attr("role", "alert")
          .children(t("categories.storage"));
      }
      return null;
    };
    const status = renderStatus();

    return h.section
      .class("border-border/60 flex flex-col gap-3 border-t pt-5")
      .children(
        h.div.children(
          h.h2.class("text-base font-semibold").children(t("categories.title")),
          h.p
            .class("text-muted-foreground text-sm")
            .children(t("categories.subtitle"))
        ),
        h.div.class("grid gap-3 sm:grid-cols-2").children(
          ...LANGUAGES.map((language) =>
            h.label.class("flex flex-col gap-1.5").children(
              h.span.class(labelClass).children(
                t("categories.name", {
                  language: languageLabels[language],
                })
              ),
              Input(h, {
                value: model.labels[language],
                class: "w-full",
                onUpdate: ({ value }) =>
                  CategoryPanelMessage.UpdatedLabel({ language, value }),
              })
            )
          )
        ),
        h.div.class("flex flex-wrap items-center gap-3").children(
          Button(h, {
            props: {
              disabled:
                model.status === "saving" ||
                !LANGUAGES.some(
                  (language) => model.labels[language].trim().length > 0
                ),
            },
            onPress: CategoryPanelMessage.Submitted(),
          }).children(
            model.editingId === null
              ? t("categories.add")
              : t("categories.saveChanges")
          ),
          model.editingId === null
            ? undefined
            : Button(h, {
                variant: "outline",
                onPress: CategoryPanelMessage.CancelledEdit(),
              }).children(t("categories.cancelEdit")),
          status
        ),
        customCategories.length === 0
          ? undefined
          : h.div
              .class("border-border/60 flex flex-col gap-2 border-t pt-4")
              .children(
                h.h3
                  .class("text-sm font-semibold")
                  .children(t("categories.yourCategories")),
                ...customCategories.map((category) =>
                  h.div
                    .class("flex items-center justify-between gap-3")
                    .attr("data-slot", "custom-category-row")
                    .children(
                      h.span
                        .class("min-w-0 truncate text-sm")
                        .children(labelFor(category, model.language)),
                      h.div.class("flex items-center gap-1").children(
                        Button(h, {
                          variant: "ghost",
                          size: "sm",
                          onPress: CategoryPanelMessage.RequestedEdit({
                            id: category.id,
                            labels: {
                              ro: category.labels.ro ?? "",
                              en: category.labels.en ?? "",
                              de: category.labels.de ?? "",
                              hu: category.labels.hu ?? "",
                            },
                          }),
                        })
                          .attr("aria-label", t("categories.edit"))
                          .attr("title", t("categories.edit"))
                          .children(
                            Icon(h, { icon: Pencil }),
                            t("categories.edit")
                          ),
                        Button(h, {
                          variant: "ghost",
                          size: "sm",
                          onPress: CategoryPanelMessage.OpenedDelete({
                            id: category.id,
                          }),
                        })
                          .attr("aria-label", t("categories.delete"))
                          .attr("title", t("categories.delete"))
                          .children(
                            Icon(h, { icon: Trash2 }),
                            t("categories.delete")
                          )
                      )
                    )
                )
              ),
        DeleteCategoryDialog(h, {
          key: "delete-category",
          open: model.pendingDelete !== null && model.counts !== null,
          language: model.language,
          categoryLabel:
            pending === undefined ? "" : labelFor(pending, model.language),
          counts: model.counts ?? {
            questions: 0,
            answered: 0,
            attempts: 0,
          },
          slideValue: model.slide,
          armed: model.armed,
          error: model.status === "deleteError",
          onSlide: (value) => CategoryPanelMessage.MovedSlide({ value }),
          onRelease: (value) => CategoryPanelMessage.ReleasedSlide({ value }),
          onConfirm: CategoryPanelMessage.ConfirmedDelete(),
          onClose: CategoryPanelMessage.ClosedDelete(),
        })
      );
  },
});

export const CategoryPanel = Component.provide(CategoryPanelBase, [
  CategoryCommand.layer,
]);
