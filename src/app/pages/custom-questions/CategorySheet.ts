import { Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ChevronDown, ChevronUp, X } from "@lucide/icons";
import { Effect, Queue, Schema, Stream } from "effect";

import { velocityOver } from "@/app/components/swipe.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { ZipPanel } from "./ZipPanel.ts";

const BAR_HEIGHT = 72;
const HEADER_HEIGHT = 56;
const DRAG_SLOP = 6;
const FLING_VELOCITY = 0.5;

const CategorySheetEvents = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  Selected: { id: Schema.String },
});

const DragState = Schema.Struct({
  pointerId: Schema.Number,
  startY: Schema.Number,
  startHeight: Schema.Number,
  height: Schema.Number,
  maxHeight: Schema.Number,
  moved: Schema.Boolean,
  samples: Schema.Array(Schema.Struct({ t: Schema.Number, y: Schema.Number })),
});

const CategorySheetMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  PressedPeek: { pointerId: Schema.Number, y: Schema.Number, t: Schema.Number },
  MovedPointer: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  ReleasedPointer: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  CancelledDrag: { pointerId: Schema.Number },
  ToggledPeek: { pointerId: Schema.Number },
  RequestedClose: {},
  Selected: { id: Schema.String },
});

const openHeight = (): number =>
  Math.max(
    BAR_HEIGHT,
    Math.round((globalThis.innerHeight || 800) - HEADER_HEIGHT)
  );

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const dragPointerEvents = (): Stream.Stream<typeof CategorySheetMessage.Type> =>
  Stream.callback((queue) =>
    Effect.gen(function* listenForDrag() {
      // eslint-disable-next-line unicorn/consistent-function-scoping
      const move = (event: PointerEvent): void => {
        Queue.offerUnsafe(
          queue,
          CategorySheetMessage.MovedPointer({
            pointerId: event.pointerId,
            y: event.clientY,
            t: performance.now(),
          })
        );
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping
      const release = (event: PointerEvent): void => {
        Queue.offerUnsafe(
          queue,
          CategorySheetMessage.ReleasedPointer({
            pointerId: event.pointerId,
            y: event.clientY,
            t: performance.now(),
          })
        );
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping
      const cancel = (event: PointerEvent): void => {
        Queue.offerUnsafe(
          queue,
          CategorySheetMessage.CancelledDrag({ pointerId: event.pointerId })
        );
      };

      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", cancel);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", release);
          window.removeEventListener("pointercancel", cancel);
        })
      );
      yield* Effect.never;
    })
  );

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
    drag: Schema.NullOr(DragState),
    suppressPointerId: Schema.NullOr(Schema.Number),
  }),
  message: CategorySheetMessage,
  events: CategorySheetEvents,
}).make({
  init: () => ({
    language: currentLanguage(),
    drag: null,
    suppressPointerId: null,
  }),
  update: ($, message) =>
    CategorySheetMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      PressedPeek: ({ pointerId, y, t }) => {
        if ($.model.drag !== null) {
          return $.model;
        }
        const maxHeight = openHeight();
        const startHeight = $.props.open ? maxHeight : BAR_HEIGHT;
        return $.evolve({
          suppressPointerId: null,
          drag: {
            pointerId,
            startY: y,
            startHeight,
            height: startHeight,
            maxHeight,
            moved: false,
            samples: [{ t, y }],
          },
        });
      },
      MovedPointer: ({ pointerId, y, t }) => {
        const { drag } = $.model;
        if (drag === null || drag.pointerId !== pointerId) {
          return $.model;
        }
        const delta = y - drag.startY;
        return $.evolve({
          drag: {
            ...drag,
            height: clamp(drag.startHeight + delta, BAR_HEIGHT, drag.maxHeight),
            moved: drag.moved || Math.abs(delta) > DRAG_SLOP,
            samples: [...drag.samples, { t, y }].slice(-8),
          },
        });
      },
      ReleasedPointer: ({ pointerId, y, t }) => {
        const { drag } = $.model;
        if (drag === null || drag.pointerId !== pointerId) {
          return $.model;
        }
        if (!drag.moved) {
          return $.evolve({ drag: null });
        }
        const velocity = velocityOver(
          drag.samples.map((sample) => ({ t: sample.t, x: sample.y })),
          t
        );
        const finalHeight = clamp(
          drag.startHeight + y - drag.startY,
          BAR_HEIGHT,
          drag.maxHeight
        );
        const midpoint = (drag.maxHeight + BAR_HEIGHT) / 2;
        const shouldOpen =
          velocity > FLING_VELOCITY ||
          (velocity >= -FLING_VELOCITY && finalHeight > midpoint);
        return $.evolve({
          drag: null,
          suppressPointerId: pointerId,
        }).emit(
          shouldOpen
            ? CategorySheetEvents.RequestedOpen()
            : CategorySheetEvents.RequestedClose()
        );
      },
      CancelledDrag: ({ pointerId }) =>
        $.model.drag?.pointerId === pointerId
          ? $.evolve({ drag: null, suppressPointerId: null })
          : $.model,
      ToggledPeek: ({ pointerId }) => {
        if ($.model.suppressPointerId === pointerId) {
          return $.evolve({ suppressPointerId: null });
        }
        return $.evolve({ suppressPointerId: null }).emit(
          $.props.open
            ? CategorySheetEvents.RequestedClose()
            : CategorySheetEvents.RequestedOpen()
        );
      },
      RequestedClose: () => $.emit(CategorySheetEvents.RequestedClose()),
      Selected: ({ id }) => $.emit(CategorySheetEvents.Selected({ id })),
    }),
  subscriptions: ({ model, props }) => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          CategorySheetMessage.ChangedLanguage({ language })
        )
      )
    ),
    ...(model.drag === null
      ? []
      : [Subscription.make("drag", dragPointerEvents())]),
    ...(props.open && model.drag === null
      ? [
          HtmlSubscription.onDocument("keydown", ({ key, defaultPrevented }) =>
            !defaultPrevented && key === "Escape"
              ? CategorySheetMessage.RequestedClose()
              : undefined
          ),
        ]
      : []),
  ],
  view: (h, model) => {
    const t = (key: string, vars?: Record<string, string>): string =>
      translate(model.language, key, vars);
    const peekCount = t("custom.categoryPeekCount", {
      count: String(h.props.count),
    });
    const dragging = model.drag !== null;
    const expanded = h.props.open || dragging;
    let height = `${BAR_HEIGHT}px`;
    if (dragging) {
      height = `${model.drag?.height ?? BAR_HEIGHT}px`;
    } else if (h.props.open) {
      height = `${openHeight()}px`;
    }

    return h.div.class("contents").children(
      expanded
        ? h.div
            .class("fixed inset-0 z-30 bg-black/50 lg:hidden")
            .attr("aria-hidden", "true")
            .on("click", CategorySheetMessage.RequestedClose())
        : undefined,
      h.section
        .class(
          "category-sheet bg-popover text-popover-foreground fixed inset-x-0 top-14 z-40 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-b-2xl border border-t-0 shadow-[0_18px_40px_rgb(0_0_0/0.24)] lg:hidden"
        )
        .attr("data-slot", "category-sheet")
        .attr("id", "category-sheet-panel")
        .attr("data-dragging", dragging ? "" : undefined)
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
                    h.div
                      .class("flex items-center justify-between gap-3 pb-3")
                      .children(
                        h.h2
                          .class("text-sm font-semibold")
                          .children(t("categories.title")),
                        h.button
                          .class(
                            "hover:bg-accent grid size-8 place-items-center rounded-md"
                          )
                          .attr("type", "button")
                          .attr("aria-label", t("custom.closeCategories"))
                          .on("click", CategorySheetMessage.RequestedClose())
                          .children(Icon(h, { icon: X }))
                      ),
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
                    }),
                    h.div
                      .class("border-border/60 mt-2 border-t pt-3")
                      .children(ZipPanel(h, { key: "sheet-zip" }))
                  )
                : undefined
            ),
          h.button
            .class(
              "bg-popover text-popover-foreground flex h-[72px] w-full flex-none touch-none flex-col justify-between rounded-b-2xl px-3 py-1.5 text-left select-none"
            )
            .attr("data-slot", "category-peek")
            .attr("type", "button")
            .attr(
              "aria-label",
              h.props.open
                ? t("custom.closeCategories")
                : t("custom.openCategories")
            )
            .attr("aria-expanded", h.props.open ? "true" : "false")
            .attr("aria-controls", "category-sheet-panel")
            .on("pointerdown", ({ pointerId, y }) =>
              CategorySheetMessage.PressedPeek({
                pointerId,
                y,
                t: performance.now(),
              })
            )
            .on("click", ({ pointerId }) =>
              CategorySheetMessage.ToggledPeek({ pointerId })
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
                    icon: h.props.open ? ChevronUp : ChevronDown,
                    class: "size-4 shrink-0 opacity-50",
                  })
                ),
              h.span
                .class("flex w-full justify-center pt-0.5 pb-0")
                .children(h.span.class("bg-border block h-1 w-9 rounded-full"))
            )
        )
    );
  },
});

export const CategorySheet = CategorySheetBase;
