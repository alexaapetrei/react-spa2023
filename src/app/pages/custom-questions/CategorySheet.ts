import { Subscription, UiSchema } from "@effect/ui";
import { Drawer } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import { ChevronDown, X } from "@lucide/icons";
import { Schema, Stream } from "effect";

import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { ZipPanel } from "./ZipPanel.ts";

const CategorySheetEvents = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  Selected: { id: Schema.String },
});

const CategorySheetMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedOpen: {
    reason: Schema.Literals(["trigger-press", "swipe"]),
  },
  RequestedClose: {
    reason: Schema.Literals([
      "trigger-press",
      "outside-press",
      "escape-key",
      "close-press",
      "focus-out",
      "close-watcher",
      "swipe",
    ]),
  },
  Selected: { id: Schema.String },
  ArmedPeek: {},
});

const CategorySheetBase = Html.component({
  name: "CategorySheet",
  props: Schema.Struct({
    open: Schema.Boolean,
    selected: Schema.optional(Schema.String),
    label: Schema.String,
    count: Schema.Number,
  }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    ignorePeekPress: Schema.Boolean,
  }),
  message: CategorySheetMessage,
  events: CategorySheetEvents,
}).make({
  init: () => ({ language: currentLanguage(), ignorePeekPress: false }),
  update: ($, message) =>
    CategorySheetMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedOpen: ({ reason }) => {
        if (reason === "swipe") {
          return $.evolve({ ignorePeekPress: true }).emit(
            CategorySheetEvents.RequestedOpen()
          );
        }
        return $.model.ignorePeekPress
          ? $.model
          : $.emit(CategorySheetEvents.RequestedOpen());
      },
      RequestedClose: ({ reason }) =>
        $.model.ignorePeekPress && reason === "trigger-press"
          ? $.model
          : $.emit(CategorySheetEvents.RequestedClose()),
      Selected: ({ id }) => $.emit(CategorySheetEvents.Selected({ id })),
      ArmedPeek: () => $.evolve({ ignorePeekPress: false }),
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
    const t = (key: string, vars?: Record<string, string>): string =>
      translate(model.language, key, vars);
    const peekCount = t("custom.categoryPeekCount", {
      count: String(h.props.count),
    });

    return Drawer(h, {
      props: { open: h.props.open, swipeDirection: "up" as const },
      onEmit: {
        RequestedOpen: ({ reason }) =>
          CategorySheetMessage.RequestedOpen({ reason }),
        RequestedClose: ({ reason }) =>
          CategorySheetMessage.RequestedClose({ reason }),
        Settled: () => {
          /* Rest is state-based; no settle side effect is needed. */
        },
        Snapped: () => {
          /* The drawer has no snap side effect here. */
        },
      },
      view: (drawer) => {
        const portal = drawer.portal(h.div);
        return h.div.class("contents").children(
          h.div
            .class("fixed inset-x-0 top-14 z-30 px-2 lg:hidden")
            .attr("data-slot", "category-peek")
            .children(
              drawer
                .swipeArea({
                  swipeDirection: "down" as const,
                  element: h.div.class("mx-auto w-full max-w-lg"),
                })
                .attr("aria-hidden", "false")
                .children(
                  drawer
                    .finalFocus(
                      drawer.trigger(
                        h.button
                          .class(
                            "bg-popover text-popover-foreground flex w-full flex-col rounded-b-2xl border border-t-0 px-3 pt-1.5 pb-1 text-left shadow-[0_10px_26px_rgb(0_0_0/0.18)]"
                          )
                          .attr("type", "button")
                          .attr("aria-label", t("custom.openCategories"))
                          .on("pointerdown", () =>
                            CategorySheetMessage.ArmedPeek()
                          )
                          .on("keydown", ({ key }) =>
                            key === "Enter" || key === " "
                              ? CategorySheetMessage.ArmedPeek()
                              : undefined
                          )
                      )
                    )
                    .children(
                      h.span
                        .class("flex w-full items-center gap-2 px-1 py-1.5")
                        .children(
                          h.span
                            .class(
                              "bg-muted grid size-7 shrink-0 place-items-center rounded-md text-[11px] font-bold"
                            )
                            .children("•"),
                          h.span
                            .class("flex min-w-0 flex-1 flex-col")
                            .children(
                              h.strong
                                .class("truncate text-sm")
                                .children(h.props.label),
                              h.small
                                .class("text-muted-foreground truncate text-xs")
                                .children(peekCount)
                            ),
                          Icon(h, {
                            icon: ChevronDown,
                            class: "size-4 shrink-0 opacity-50",
                          })
                        ),
                      h.span
                        .class("flex w-full justify-center pt-0.5 pb-1")
                        .children(
                          h.span.class("bg-border block h-1 w-9 rounded-full")
                        )
                    )
                )
            ),
          portal?.children(
            drawer.backdrop(
              h.div.class("fixed inset-0 z-40 bg-black/50 lg:hidden")
            ),
            drawer
              .viewport(
                h.div.class(
                  "fixed inset-x-0 top-14 bottom-0 z-50 flex items-start justify-center overflow-hidden lg:hidden"
                )
              )
              .children(
                drawer
                  .popup(
                    h.div
                      .class(
                        "category-sheet bg-popover text-popover-foreground flex h-[72svh] max-h-full w-full max-w-lg flex-col overflow-hidden rounded-b-2xl border-b outline-none shadow-2xl will-change-transform"
                      )
                      .attr("data-slot", "category-sheet")
                  )
                  .children(
                    h.div.class("bg-border mx-auto mt-2 h-1 w-9 rounded-full"),
                    h.div
                      .class(
                        "flex items-center justify-between gap-3 px-4 pt-1 pb-2"
                      )
                      .children(
                        drawer
                          .title(h.h2)
                          .class("text-sm font-semibold")
                          .children(t("categories.title")),
                        drawer
                          .close(
                            h.button
                              .class(
                                "hover:bg-accent grid size-8 place-items-center rounded-md"
                              )
                              .attr("type", "button")
                              .attr("aria-label", t("custom.closeCategories"))
                          )
                          .children(Icon(h, { icon: X }))
                      ),
                    drawer
                      .content(
                        h.div.class(
                          "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-4"
                        )
                      )
                      .children(
                        CategoryPanel(h, {
                          key: "sheet-categories",
                          props: {
                            variant: "sheet" as const,
                            selected: h.props.selected,
                          },
                          onEmit: {
                            Selected: ({ id }) =>
                              CategorySheetMessage.Selected({ id }),
                          },
                        })
                      ),
                    h.div
                      .class("border-border/60 border-t px-4 py-3")
                      .children(ZipPanel(h, { key: "sheet-zip" }))
                  )
              )
          )
        );
      },
    });
  },
});

export const CategorySheet = CategorySheetBase;
