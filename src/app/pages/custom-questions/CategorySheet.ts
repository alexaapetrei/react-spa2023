import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { cn } from "cn";
import { Schema, Stream } from "effect";

import { I18n, currentLanguage } from "@/app/services/i18n.ts";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { ZipPanel } from "./ZipPanel.ts";

const CategorySheetEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  Selected: { id: Schema.String },
});

const CategorySheetMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedClose: {},
  Selected: { id: Schema.String },
});

const CategorySheetBase = Html.component({
  name: "CategorySheet",
  props: Schema.Struct({
    open: Schema.Boolean,
    dragging: Schema.Boolean,
    height: Schema.Number,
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
  view: (h) => {
    const expanded = h.props.open || h.props.dragging;
    const height = `${Math.max(0, h.props.height)}px`;

    return h.div.class("contents").children(
      expanded
        ? h.div
            .class("fixed inset-x-0 top-14 bottom-0 z-30 bg-black/50 lg:hidden")
            .attr("aria-hidden", "true")
            .on("click", CategorySheetMessage.RequestedClose())
        : undefined,
      h.section
        .class(
          cn(
            "category-sheet bg-popover text-popover-foreground fixed inset-x-0 top-14 z-40 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-b-2xl border-t-0 lg:hidden",
            expanded
              ? "border shadow-[0_18px_40px_rgb(0_0_0/0.24)]"
              : "border-0 shadow-none"
          )
        )
        .attr("data-slot", "category-sheet")
        .attr("id", "category-sheet-panel")
        .attr("data-dragging", h.props.dragging ? "" : undefined)
        .attr("data-open", expanded ? "" : undefined)
        .style({ height })
        .children(
          h.div
            .class(
              "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
            )
            .attr("aria-hidden", expanded ? undefined : "true")
            .attr("inert", expanded ? undefined : "")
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
            )
        )
    );
  },
});

export const CategorySheet = CategorySheetBase;
