import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { cn } from "cn";
import { Schema, Stream } from "effect";

import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { ZipPanel } from "./ZipPanel.ts";

const CategorySheetEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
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
  RequestedClose: {},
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

const CategorySheetBase = Html.component({
  name: "CategorySheet",
  props: Schema.Struct({
    open: Schema.Boolean,
    dragging: Schema.Boolean,
    translate: Schema.Number,
    selected: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
  }),
  message: CategorySheetMessage,
  events: CategorySheetEvents,
}).make({
  init: () => ({
    language: currentLanguage(),
  }),
  update: ($, message) =>
    CategorySheetMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedClose: () => $.emit(CategorySheetEvents.RequestedClose()),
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
  ],
  view: (h, model) => {
    const expanded = h.props.open || h.props.dragging;
    const label = translate(model.language, "custom.closeCategories");

    return h.div.class("contents").children(
      expanded
        ? h.div
            .class("fixed inset-0 z-30 bg-black/50 lg:hidden")
            .attr("aria-hidden", "true")
            .on("click", CategorySheetMessage.RequestedClose())
        : undefined,
      h.div
        .class(
          "pointer-events-none fixed inset-x-0 top-0 bottom-4 z-40 overflow-hidden lg:hidden"
        )
        .children(
          h.section
            .class(
              cn(
                "category-sheet bg-popover text-popover-foreground mx-auto flex h-full w-full max-w-lg flex-col overflow-hidden rounded-b-2xl lg:hidden",
                expanded
                  ? "pointer-events-auto border shadow-[0_18px_40px_rgb(0_0_0/0.24)]"
                  : "pointer-events-none border-0 shadow-none"
              )
            )
            .attr("data-slot", "category-sheet")
            .attr("id", "category-sheet-panel")
            .attr("data-dragging", h.props.dragging ? "" : undefined)
            .attr("data-open", expanded ? "" : undefined)
            .attr("aria-hidden", expanded ? undefined : "true")
            .attr("inert", expanded ? undefined : "")
            .style({ transform: `translateY(${h.props.translate}px)` })
            .children(
              h.div
                .class(
                  "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
                )
                .children(
                  expanded
                    ? h.div.class("px-4 pt-4 pb-2").children(
                        CategoryPanel(h, {
                          key: "sheet-categories",
                          props: {
                            variant: "sheet" as const,
                            selected: h.props.selected,
                          },
                          onEmit: {
                            Selected: ({ id }) =>
                              CategorySheetMessage.Selected({ id }),
                            RequestedClose: () =>
                              CategorySheetMessage.RequestedClose(),
                          },
                        }),
                        h.div
                          .class("border-border/60 mt-2 border-t pt-3")
                          .children(ZipPanel(h, { key: "sheet-zip" }))
                      )
                    : undefined
                ),
              h.button
                .class(
                  "bg-popover text-muted-foreground hover:text-foreground flex h-11 w-full flex-none touch-none items-center justify-center border-t select-none"
                )
                .attr("type", "button")
                .attr("data-slot", "category-handle")
                .attr("aria-label", label)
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
                )
            )
        )
    );
  },
});

export const CategorySheet = CategorySheetBase;
