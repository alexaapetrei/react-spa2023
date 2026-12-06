import { Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ChevronLeft, Plus, X } from "@lucide/icons";
import { cn } from "cn";
import { Schema, Stream } from "effect";

import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";

export const CATEGORY_RAIL_QUERY = "(min-width: 1024px)";

export const categoryRailMatches = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(CATEGORY_RAIL_QUERY).matches;

const CategorySheetEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  RequestedReveal: { reveal: Schema.Literals(["half", "full"]) },
  Selected: { id: Schema.String },
  PressedHandle: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  MovedHandle: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  ReleasedHandle: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  CancelledHandle: { pointerId: Schema.Number },
  ToggledHandle: { pointerId: Schema.Number },
});

const CategorySheetMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedViewport: { wide: Schema.Boolean },
  ChangedView: {
    view: Schema.Literals(["list", "edit"]),
    editingId: Schema.optionalKey(Schema.String),
    canSave: Schema.Boolean,
    saving: Schema.Boolean,
  },
  RanCommand: { kind: Schema.Literals(["new", "save", "back"]) },
  ClearedCommand: {},
  RequestedClose: {},
  RequestedReveal: { reveal: Schema.Literals(["half", "full"]) },
  Selected: { id: Schema.String },
  PressedHandle: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  MovedHandle: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  ReleasedHandle: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  CancelledHandle: { pointerId: Schema.Number },
  ToggledHandle: { pointerId: Schema.Number },
});

const CATEGORY_HEADER_HEIGHT = 56;

const CategorySheetBase = Html.component({
  name: "CategorySheet",
  props: Schema.Struct({
    open: Schema.Boolean,
    dragging: Schema.Boolean,
    height: Schema.Number,
    offset: Schema.Number,
    selected: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    wide: Schema.Boolean,
    view: Schema.Literals(["list", "edit"]),
    editingId: Schema.NullOr(Schema.String),
    canSave: Schema.Boolean,
    saving: Schema.Boolean,
    commandKind: Schema.NullOr(Schema.Literals(["new", "save", "back"])),
    commandSeq: Schema.Number,
  }),
  message: CategorySheetMessage,
  events: CategorySheetEvents,
}).make({
  init: () => ({
    language: currentLanguage(),
    wide: categoryRailMatches(),
    view: "list" as const,
    editingId: null,
    canSave: false,
    saving: false,
    commandKind: null,
    commandSeq: 0,
  }),
  update: ($, message) =>
    CategorySheetMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedViewport: ({ wide }) => $.evolve({ wide }),
      ChangedView: ({ view, editingId, canSave, saving }) =>
        $.evolve({
          view,
          editingId: editingId ?? null,
          canSave,
          saving,
        }),
      RanCommand: ({ kind }) =>
        $.evolve({
          commandKind: kind,
          commandSeq: $.model.commandSeq + 1,
        }),
      ClearedCommand: () => $.evolve({ commandKind: null }),
      RequestedClose: () => $.emit(CategorySheetEvents.RequestedClose()),
      RequestedReveal: ({ reveal }) =>
        $.emit(CategorySheetEvents.RequestedReveal({ reveal })),
      Selected: ({ id }) => $.emit(CategorySheetEvents.Selected({ id })),
      PressedHandle: ({ pointerId, y, t }) =>
        $.emit(CategorySheetEvents.PressedHandle({ pointerId, y, t })),
      MovedHandle: ({ pointerId, y, t }) =>
        $.emit(CategorySheetEvents.MovedHandle({ pointerId, y, t })),
      ReleasedHandle: ({ pointerId, y, t }) =>
        $.emit(CategorySheetEvents.ReleasedHandle({ pointerId, y, t })),
      CancelledHandle: ({ pointerId }) =>
        $.emit(CategorySheetEvents.CancelledHandle({ pointerId })),
      ToggledHandle: ({ pointerId }) =>
        $.emit(CategorySheetEvents.ToggledHandle({ pointerId })),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          CategorySheetMessage.ChangedLanguage({ language })
        )
      )
    ),
    HtmlSubscription.onMediaQuery(CATEGORY_RAIL_QUERY, (wide) =>
      CategorySheetMessage.ChangedViewport({ wide })
    ),
  ],
  view: (h, model) => {
    const expanded = h.props.open;
    const visible = Math.max(0, h.props.height - h.props.offset);

    return h.div.class("contents").children(
      expanded
        ? h.div
            .class("fixed inset-0 z-30 bg-black/50 lg:hidden")
            .attr("aria-hidden", "true")
            .on("click", CategorySheetMessage.RequestedClose())
        : undefined,
      h.section
        .class(
          cn(
            "category-sheet bg-popover text-popover-foreground fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-b-0 lg:hidden",
            expanded
              ? "pointer-events-auto shadow-[0_-18px_40px_rgb(0_0_0/0.24)]"
              : "pointer-events-none border-0 shadow-none"
          )
        )
        .attr("data-slot", "category-sheet")
        .attr("id", "category-sheet-panel")
        .attr("data-dragging", h.props.dragging ? "" : undefined)
        .attr("data-open", expanded ? "" : undefined)
        .attr("aria-hidden", expanded ? undefined : "true")
        .attr("inert", expanded ? undefined : "")
        .style({
          height: `${Math.max(0, h.props.height)}px`,
          "--category-y": `${Math.max(0, h.props.offset)}px`,
        })
        .children(
          h.div
            .class(
              "bg-popover flex h-14 flex-none items-center gap-2 border-b px-3"
            )
            .attr("data-slot", "category-header")
            .children(
              model.view === "list"
                ? Button(h, {
                    variant: "outline",
                    size: "sm",
                    onPress: CategorySheetMessage.RanCommand({ kind: "new" }),
                  }).children(
                    Icon(h, { icon: Plus }),
                    translate(model.language, "categories.new")
                  )
                : Button(h, {
                    variant: "ghost",
                    size: "icon",
                    onPress: CategorySheetMessage.RanCommand({ kind: "back" }),
                  })
                    .attr(
                      "aria-label",
                      translate(model.language, "common.back")
                    )
                    .attr("title", translate(model.language, "common.back"))
                    .children(Icon(h, { icon: ChevronLeft, class: "size-5" })),
              h.button
                .class(
                  "bg-popover text-muted-foreground hover:text-foreground flex h-full min-w-20 flex-1 touch-none items-center justify-center select-none"
                )
                .attr("type", "button")
                .attr("data-slot", "category-handle")
                .attr("aria-label", translate(model.language, "common.resize"))
                .on(
                  "pointerdown",
                  ({ pointerId, y }) =>
                    CategorySheetMessage.PressedHandle({
                      pointerId,
                      y,
                      t: performance.now(),
                    }),
                  { capturePointer: true }
                )
                .on("pointermove", ({ pointerId, y }) =>
                  CategorySheetMessage.MovedHandle({
                    pointerId,
                    y,
                    t: performance.now(),
                  })
                )
                .on("pointerup", ({ pointerId, y }) =>
                  CategorySheetMessage.ReleasedHandle({
                    pointerId,
                    y,
                    t: performance.now(),
                  })
                )
                .on("pointercancel", ({ pointerId }) =>
                  CategorySheetMessage.CancelledHandle({ pointerId })
                )
                .on("click", ({ pointerId }) =>
                  CategorySheetMessage.ToggledHandle({ pointerId })
                )
                .children(
                  h.span.class(
                    "bg-muted-foreground/70 block h-1 w-9 rounded-full"
                  )
                ),
              model.view === "list"
                ? Button(h, {
                    variant: "outline",
                    size: "icon",
                    class: "size-11",
                    onPress: CategorySheetMessage.RequestedClose(),
                  })
                    .attr(
                      "aria-label",
                      translate(model.language, "custom.closeCategories")
                    )
                    .attr(
                      "title",
                      translate(model.language, "custom.closeCategories")
                    )
                    .children(Icon(h, { icon: X, class: "size-6" }))
                : Button(h, {
                    variant: "outline",
                    size: "sm",
                    props: {
                      disabled: !model.canSave || model.saving,
                    },
                    onPress: CategorySheetMessage.RanCommand({ kind: "save" }),
                  }).children(
                    translate(
                      model.language,
                      model.editingId === null
                        ? "categories.add"
                        : "categories.saveChanges"
                    )
                  )
            ),
          h.div
            .class(
              "flex min-h-0 flex-none flex-col overflow-y-auto overscroll-contain"
            )
            .style({
              height: `${Math.max(0, visible - CATEGORY_HEADER_HEIGHT)}px`,
            })
            .children(
              h.div.class(expanded ? "px-4 pt-4 pb-2" : "hidden").children(
                categoryRailMatches()
                  ? undefined
                  : CategoryPanel(h, {
                      key: "sheet-categories",
                      props: {
                        variant: "sheet" as const,
                        selected: h.props.selected,
                        ...(model.commandKind === null
                          ? {}
                          : {
                              commandKind: model.commandKind,
                              commandSeq: model.commandSeq,
                            }),
                      },
                      onEmit: {
                        Selected: ({ id }) =>
                          CategorySheetMessage.Selected({ id }),
                        RequestedClose: () =>
                          CategorySheetMessage.RequestedClose(),
                        RequestedReveal: ({ reveal }) =>
                          CategorySheetMessage.RequestedReveal({ reveal }),
                        ChangedView: (view) =>
                          CategorySheetMessage.ChangedView(view),
                        CommandApplied: () =>
                          CategorySheetMessage.ClearedCommand(),
                      },
                    })
              )
            )
        )
    );
  },
});

export const CategorySheet = CategorySheetBase;
