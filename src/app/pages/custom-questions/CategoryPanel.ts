/* eslint-disable max-classes-per-file */
import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlCommand } from "@effect/ui/html";
import {
  ChevronLeft,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from "@lucide/icons";
import { cn } from "cn";
import { Effect, Schema, Stream } from "effect";

import { ConfirmDialog } from "@/app/components/ConfirmDialog.ts";
import {
  Categories,
  categoriesOf,
  hiddenCategoriesOf,
} from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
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
import type { StoredCategory } from "@/lib/db/categories";
import type { CategoryDeleteCounts } from "@/lib/db/category-delete";
import { addCategory, renameCategory } from "@/lib/db/category-write";
import { hideCategory, restoreCategory } from "@/lib/db/hidden-categories";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { categoryQuestionCount, customQuestionCounts } from "./counts.ts";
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

const CategoryPanelEvents = UiSchema.TaggedEnum({
  Selected: { id: Schema.String },
  RequestedClose: {},
  RequestedReveal: { reveal: Schema.Literals(["half", "full"]) },
  ChangedView: {
    view: Schema.Literals(["list", "edit"]),
    editingId: Schema.optionalKey(Schema.String),
    canSave: Schema.Boolean,
    saving: Schema.Boolean,
  },
  CommandApplied: {},
});

const CategoryPanelMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  PickedLabelLanguage: { language: Schema.Literals(LANGUAGES) },
  ToggledAddLanguage: {},
  AddedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedCreate: {},
  RequestedClose: {},
  ReportedView: {},
  SelectedCategory: { id: Schema.String },
  UpdatedLabel: {
    language: Schema.Literals(LANGUAGES),
    value: Schema.String,
  },
  Submitted: {},
  Saved: {},
  Failed: {},
  RequestedEdit: { id: Schema.String, labels: CategoryPanelArgs },
  CancelledEdit: {},
  RequestedRemove: { id: Schema.String },
  CancelledRemove: {},
  ConfirmedRemove: {},
  RequestedRestore: { id: Schema.String },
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
  labelLanguage: Schema.Literals(LANGUAGES),
  visibleLanguages: Schema.Array(Schema.Literals(LANGUAGES)),
  addingLanguage: Schema.Boolean,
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
  creating: Schema.Boolean,
  editingId: Schema.NullOr(Schema.String),
  pendingRemove: Schema.NullOr(Schema.String),
  pendingDelete: Schema.NullOr(Schema.String),
  counts: Schema.NullOr(CategoryCounts),
  slide: Schema.Number,
  armed: Schema.Boolean,
  viewDirection: Schema.Literals(["forward", "back"]),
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
          if (labels === undefined) {
            return Effect.succeed(CategoryPanelMessage.Failed());
          }
          if (args.action === "rename") {
            if (id === undefined) {
              return Effect.succeed(CategoryPanelMessage.Failed());
            }
            return Effect.try({
              try: () => renameCategory(id, labels, store),
              catch: (cause) => cause,
            }).pipe(
              Effect.match({
                onFailure: () => CategoryPanelMessage.Failed(),
                onSuccess: (result) =>
                  result === undefined
                    ? CategoryPanelMessage.Failed()
                    : CategoryPanelMessage.Saved(),
              })
            );
          }
          return Effect.try({
            try: () => addCategory(labels, store),
            catch: (cause) => cause,
          }).pipe(
            Effect.match({
              onFailure: () => CategoryPanelMessage.Failed(),
              onSuccess: () => CategoryPanelMessage.Saved(),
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

class HideBuiltInCategory extends Command.Service<HideBuiltInCategory>()(
  "categories/HideBuiltInCategoryFromPanel",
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

class RestoreHiddenCategory extends Command.Service<RestoreHiddenCategory>()(
  "categories/RestoreHiddenCategoryFromPanel",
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

const groupLabelClass =
  "text-muted-foreground mt-2 text-[10px] font-semibold tracking-wider uppercase first:mt-0";
const rowButtonClass =
  "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left";
const rowKeyClass =
  "bg-muted grid size-7 shrink-0 place-items-center rounded-md text-[11px] font-bold";

const canSaveWith = (
  labels: Record<Language, string>,
  status: string
): boolean =>
  status !== "saving" &&
  LANGUAGES.some((language) => labels[language].trim().length > 0);

const commandMessageOf = (
  kind: "new" | "save" | "back"
): typeof CategoryPanelMessage.Type => {
  if (kind === "new") {
    return CategoryPanelMessage.RequestedCreate();
  }
  if (kind === "save") {
    return CategoryPanelMessage.Submitted();
  }
  return CategoryPanelMessage.CancelledEdit();
};

const CategoryNameControl = Html.ref("CategoryPanelName", "input");

const focusName = (caret: number) => [
  HtmlCommand.focus(CategoryNameControl, () => Component.noop, {
    preventScroll: true,
  }),
  HtmlCommand.select(CategoryNameControl, () => Component.noop, {
    start: caret,
  }),
];

const CategoryPanelBase = Html.component({
  name: "CategoryPanel",
  props: Schema.Struct({
    selected: Schema.optional(Schema.String),
    variant: Schema.optional(Schema.Literals(["rail", "sheet"])),
    commandKind: Schema.optionalKey(Schema.Literals(["new", "save", "back"])),
    commandSeq: Schema.optionalKey(Schema.Number),
  }),
  model: CategoryPanelModel,
  message: CategoryPanelMessage,
  events: CategoryPanelEvents,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    labelLanguage: currentLanguage(),
    visibleLanguages: [currentLanguage()],
    addingLanguage: false,
    labels: emptyLabels(),
    status: "idle",
    creating: false,
    pendingRemove: null,
    pendingDelete: null,
    counts: null,
    slide: 0,
    armed: false,
    editingId: null,
    viewDirection: "forward",
  }),
  update: ($, message) =>
    CategoryPanelMessage.match(message, {
      ChangedLanguage: ({ language }) =>
        $.evolve({
          language,
          labelLanguage: language,
          visibleLanguages: $.model.visibleLanguages.includes(language)
            ? $.model.visibleLanguages
            : [...$.model.visibleLanguages, language],
        }),
      PickedLabelLanguage: ({ language }) =>
        $.evolve({
          labelLanguage: language,
          visibleLanguages: $.model.visibleLanguages.includes(language)
            ? $.model.visibleLanguages
            : [...$.model.visibleLanguages, language],
        }),
      ToggledAddLanguage: () =>
        $.evolve({ addingLanguage: !$.model.addingLanguage }),
      AddedLanguage: ({ language }) =>
        $.evolve({
          addingLanguage: false,
          labelLanguage: language,
          visibleLanguages: $.model.visibleLanguages.includes(language)
            ? $.model.visibleLanguages
            : [...$.model.visibleLanguages, language],
        }),
      RequestedCreate: () =>
        $.evolve({
          creating: true,
          viewDirection: "forward",
          editingId: null,
          labelLanguage: $.model.language,
          visibleLanguages: [$.model.language],
          addingLanguage: false,
          labels: emptyLabels(),
          status: "idle",
        })
          .emit(CategoryPanelEvents.RequestedReveal({ reveal: "full" }))
          .emit(CategoryPanelEvents.CommandApplied())
          .run(...focusName(0)),
      RequestedClose: () => $.emit(CategoryPanelEvents.RequestedClose()),
      ReportedView: () =>
        $.emit(
          CategoryPanelEvents.ChangedView({
            view: $.model.creating ? "edit" : "list",
            ...($.model.editingId === null
              ? {}
              : { editingId: $.model.editingId }),
            canSave: canSaveWith($.model.labels, $.model.status),
            saving: $.model.status === "saving",
          })
        ),
      SelectedCategory: ({ id }) =>
        $.emit(CategoryPanelEvents.Selected({ id })),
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
        const { editingId } = $.model;
        return $.evolve({ status: "saving" })
          .run(
            CategoryCommand.make(
              editingId === null
                ? { action: "save", labels: $.model.labels }
                : { action: "rename", id: editingId, labels: $.model.labels }
            )
          )
          .emit(CategoryPanelEvents.CommandApplied());
      },
      Saved: () =>
        $.evolve({
          labels: emptyLabels(),
          editingId: null,
          creating: false,
          viewDirection: "back",
          status: $.model.editingId === null ? "saved" : "edited",
        }).emit(CategoryPanelEvents.RequestedReveal({ reveal: "half" })),
      Failed: () => $.evolve({ status: "error" }),
      RequestedEdit: ({ id, labels }) => {
        const { language } = $.model;
        return $.evolve({
          creating: true,
          viewDirection: "forward",
          editingId: id,
          labelLanguage: language,
          visibleLanguages: [
            language,
            ...LANGUAGES.filter(
              (code) =>
                code !== language && (labels[code] ?? "").trim().length > 0
            ),
          ],
          addingLanguage: false,
          labels: {
            ro: labels.ro,
            en: labels.en,
            de: labels.de,
            hu: labels.hu,
          },
          status: "idle",
        })
          .emit(CategoryPanelEvents.RequestedReveal({ reveal: "full" }))
          .run(...focusName(labels[language].length));
      },
      CancelledEdit: () =>
        $.evolve({
          creating: false,
          editingId: null,
          labels: emptyLabels(),
          status: "idle",
          viewDirection: "back",
        })
          .emit(CategoryPanelEvents.RequestedReveal({ reveal: "half" }))
          .emit(CategoryPanelEvents.CommandApplied()),
      RequestedRemove: ({ id }) => $.evolve({ pendingRemove: id }),
      CancelledRemove: () => $.evolve({ pendingRemove: null }),
      ConfirmedRemove: () => {
        const id = $.model.pendingRemove;
        return id === null
          ? $.model
          : $.evolve({ pendingRemove: null }).run(
              HideBuiltInCategory.make({ id })
            );
      },
      RequestedRestore: ({ id }) => $.run(RestoreHiddenCategory.make({ id })),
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
  subscriptions: ({ model, props }) => {
    const { commandKind, commandSeq } = props;
    return [
      Subscription.make(
        "view",
        [
          model.creating ? "edit" : "list",
          model.editingId ?? "",
          canSaveWith(model.labels, model.status) ? "1" : "0",
          model.status,
          ...LANGUAGES.map((language) => model.labels[language]),
        ].join("\u0000"),
        () => Stream.make(CategoryPanelMessage.ReportedView())
      ),
      ...(commandKind === undefined || commandSeq === undefined
        ? []
        : [
            Subscription.make("command", `${commandKind}:${commandSeq}`, () =>
              Stream.make(commandMessageOf(commandKind))
            ),
          ]),
      Subscription.make(
        "language",
        Stream.fromEffect(I18n).pipe(
          Stream.flatMap((i18n) => i18n.language),
          Stream.map((language) =>
            CategoryPanelMessage.ChangedLanguage({ language })
          )
        )
      ),
    ];
  },
  // eslint-disable-next-line complexity
  view: (h, model) => {
    const t = (key: string, vars?: Record<string, string>): string =>
      translate(model.language, key, vars);
    const categories = categoriesOf(h.queries.categories);
    const hidden = hiddenCategoriesOf(h.queries.categories);
    const customCategories = categories
      .filter((category) => !category.builtIn)
      .toReversed();
    const builtInCategories = categories.filter((category) => category.builtIn);
    const customCounts = customQuestionCounts(
      customQuestionsOf(h.queries.customQuestions)
    );
    const countOf = (id: string): number =>
      categoryQuestionCount(id, customCounts);
    const { selected } = h.props;
    const pendingRemove =
      model.pendingRemove === null
        ? undefined
        : categories.find((category) => category.id === model.pendingRemove);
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
    const sheet = h.props.variant === "sheet";
    const orderedLabelLanguages = [
      ...(model.visibleLanguages.includes(model.language)
        ? [model.language]
        : []),
      ...LANGUAGES.filter(
        (language) =>
          language !== model.language &&
          model.visibleLanguages.includes(language)
      ),
    ];
    const remainingLabelLanguages = LANGUAGES.filter(
      (language) => !model.visibleLanguages.includes(language)
    );

    const row = (category: StoredCategory) => {
      const { id } = category;
      const active = selected === id;
      return h.div
        .class(
          cn(
            "flex min-h-10 items-center gap-1 rounded-lg",
            active && "bg-muted"
          )
        )
        .attr("data-slot", "category-row")
        .attr("data-selected", active ? "true" : undefined)
        .children(
          h.button
            .class(rowButtonClass)
            .attr("type", "button")
            .attr("aria-current", active ? "true" : undefined)
            .on("click", () => CategoryPanelMessage.SelectedCategory({ id }))
            .children(
              h.span
                .class(rowKeyClass)
                .children(category.builtIn ? id.toUpperCase() : "•"),
              h.span
                .class("min-w-0 flex-1 truncate text-sm")
                .children(labelFor(category, model.language)),
              h.span
                .class("text-muted-foreground text-xs tabular-nums")
                .children(String(countOf(id)))
            ),
          category.builtIn
            ? Button(h, {
                variant: "ghost",
                size: "icon-sm",
                onPress: CategoryPanelMessage.RequestedRemove({ id }),
              })
                .attr("aria-label", t("removed.removeAction"))
                .attr("title", t("removed.removeAction"))
                .children(Icon(h, { icon: MoreVertical }))
            : h.div.class("flex items-center gap-1").children(
                Button(h, {
                  variant: "ghost",
                  size: "icon-sm",
                  onPress: CategoryPanelMessage.RequestedEdit({
                    id,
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
                  .children(Icon(h, { icon: Pencil })),
                Button(h, {
                  variant: "ghost",
                  size: "icon-sm",
                  onPress: CategoryPanelMessage.OpenedDelete({ id }),
                })
                  .attr("aria-label", t("categories.delete"))
                  .attr("title", t("categories.delete"))
                  .children(Icon(h, { icon: Trash2 }))
              )
        );
    };

    const editorBody = h.div
      .class("flex flex-col gap-3")
      .attr("data-slot", "category-editor")
      .children(
        h.div.class("border-border flex items-center gap-1 border-b").children(
          ...orderedLabelLanguages.map((language) =>
            h.button
              .class(
                cn(
                  "-mb-px border-b-2 px-3 py-1.5 text-xs font-semibold",
                  model.labelLanguage === language
                    ? "border-primary text-foreground"
                    : "text-muted-foreground border-transparent"
                )
              )
              .attr("type", "button")
              .on("click", () =>
                CategoryPanelMessage.PickedLabelLanguage({ language })
              )
              .children(languageLabels[language])
          ),
          remainingLabelLanguages.length === 0
            ? undefined
            : h.button
                .class(
                  "-mb-px border-b-2 border-transparent px-2 py-1.5 text-muted-foreground"
                )
                .attr("type", "button")
                .attr("aria-label", t("categories.addLanguage"))
                .on("click", CategoryPanelMessage.ToggledAddLanguage())
                .children(Icon(h, { icon: Plus, class: "size-4" }))
        ),
        model.addingLanguage && remainingLabelLanguages.length > 0
          ? h.div.class("flex flex-wrap gap-1").children(
              ...remainingLabelLanguages.map((language) =>
                h.button
                  .class(
                    "border-border rounded-md border px-2 py-1 text-xs font-semibold"
                  )
                  .attr("type", "button")
                  .on("click", () =>
                    CategoryPanelMessage.AddedLanguage({ language })
                  )
                  .children(languageLabels[language])
              )
            )
          : undefined,
        h.label.class("flex flex-col gap-1").children(
          h.span.class(labelClass).children(t("categories.name")),
          Input(h, {
            element: h.input.ref(CategoryNameControl),
            value: model.labels[model.labelLanguage],
            class: "w-full",
            onUpdate: ({ value }) =>
              CategoryPanelMessage.UpdatedLabel({
                language: model.labelLanguage,
                value,
              }),
          }).on(
            "keydown",
            ({ key, composing }) =>
              key === "Enter" && !composing
                ? CategoryPanelMessage.Submitted()
                : undefined,
            { preventDefault: true }
          )
        ),
        status
      );

    if (model.creating) {
      return h.div
        .key("edit")
        .class("category-view flex flex-col gap-4")
        .attr("data-slot", "category-manager")
        .attr("data-nav", model.viewDirection)
        .attr("data-view", "edit")
        .children(
          sheet
            ? undefined
            : h.div
                .class(
                  cn(
                    "flex items-center gap-2",
                    sheet && "bg-popover sticky top-0 z-10 -mx-4 px-4 py-2"
                  )
                )
                .children(
                  Button(h, {
                    variant: "ghost",
                    size: "icon",
                    onPress: CategoryPanelMessage.CancelledEdit(),
                  })
                    .attr("aria-label", t("common.back"))
                    .attr("title", t("common.back"))
                    .children(Icon(h, { icon: ChevronLeft, class: "size-5" })),
                  h.h2
                    .class("min-w-0 flex-1 truncate text-base font-semibold")
                    .children(
                      model.editingId === null
                        ? t("categories.new")
                        : t("categories.edit")
                    ),
                  Button(h, {
                    size: "sm",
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
                  )
                ),
          editorBody
        );
    }

    return h.div
      .key("list")
      .class("category-view flex flex-col gap-4")
      .attr("data-slot", "category-manager")
      .attr("data-nav", model.viewDirection)
      .attr("data-view", "list")
      .children(
        sheet
          ? undefined
          : h.div.class("flex items-center justify-between gap-2").children(
              ...(sheet
                ? [
                    Button(h, {
                      variant: "outline",
                      size: "sm",
                      onPress: CategoryPanelMessage.RequestedCreate(),
                    }).children(Icon(h, { icon: Plus }), t("categories.new")),
                    Button(h, {
                      variant: "ghost",
                      size: "icon",
                      onPress: CategoryPanelMessage.RequestedClose(),
                    })
                      .attr("aria-label", t("custom.closeCategories"))
                      .attr("title", t("custom.closeCategories"))
                      .children(Icon(h, { icon: X, class: "size-6" })),
                  ]
                : [
                    h.h2
                      .class("text-base font-semibold")
                      .children(t("categories.title")),
                    Button(h, {
                      variant: "outline",
                      size: "sm",
                      onPress: CategoryPanelMessage.RequestedCreate(),
                    }).children(Icon(h, { icon: Plus }), t("categories.new")),
                  ])
            ),
        sheet
          ? undefined
          : h.p
              .class("text-muted-foreground text-sm")
              .children(t("categories.subtitle")),
        status,
        h.nav
          .class("flex flex-col gap-0.5")
          .attr("aria-label", t("categories.title"))
          .children(
            customCategories.length === 0
              ? undefined
              : h.p
                  .class(groupLabelClass)
                  .children(t("categories.yourCategories")),
            ...customCategories.map((category) => row(category)),
            builtInCategories.length === 0
              ? undefined
              : h.p
                  .class(groupLabelClass)
                  .children(t("custom.builtInCategories")),
            ...builtInCategories.map((category) => row(category)),
            hidden.length === 0
              ? undefined
              : h.section
                  .class(
                    "border-border/60 mt-2 flex flex-col gap-0.5 border-t pt-3"
                  )
                  .attr("data-slot", "removed-categories")
                  .children(
                    h.p.class(groupLabelClass).children(t("removed.title")),
                    h.p
                      .class("text-muted-foreground mb-1 text-xs")
                      .children(t("removed.description")),
                    ...hidden.map((category) =>
                      h.div
                        .class("flex min-h-10 items-center gap-2 py-1")
                        .attr("data-removed-category", category.id)
                        .children(
                          h.span
                            .class(cn(rowKeyClass, "opacity-50"))
                            .children(
                              category.builtIn ? category.id.toUpperCase() : "•"
                            ),
                          h.span
                            .class(
                              "text-muted-foreground min-w-0 flex-1 truncate text-sm line-through"
                            )
                            .children(labelFor(category, model.language)),
                          Button(h, {
                            variant: "ghost",
                            size: "sm",
                            onPress: CategoryPanelMessage.RequestedRestore({
                              id: category.id,
                            }),
                          }).children(t("removed.restore"))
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
        }),
        ConfirmDialog(h, {
          key: "confirm-remove-category",
          open: model.pendingRemove !== null && pendingRemove !== undefined,
          title: t("removed.removeTitle"),
          description:
            pendingRemove === undefined
              ? undefined
              : t("removed.removeDescription", {
                  category: labelFor(pendingRemove, model.language),
                  questions: String(customCounts[pendingRemove.id] ?? 0),
                }),
          cancelLabel: t("common.cancel"),
          confirmLabel: t("removed.removeAction"),
          onConfirm: CategoryPanelMessage.ConfirmedRemove(),
          onClose: CategoryPanelMessage.CancelledRemove(),
        })
      );
  },
});

export const CategoryPanel = Component.provide(CategoryPanelBase, [
  CategoryCommand.layer,
  HideBuiltInCategory.layer,
  RestoreHiddenCategory.layer,
]);
