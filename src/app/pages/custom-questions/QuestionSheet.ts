import { Component, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "@effect/ui/html";
import { X } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Queue, Schema, Stream } from "effect";
import type * as Cause from "effect/Cause";

import { LockPageScroll } from "@/app/components/drawer/scroll-lock.ts";
import { velocityOver } from "@/app/components/swipe.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";

import { QuestionForm } from "./QuestionForm.ts";

const CLOSED_HEIGHT = 0;
const TOP_GAP = 16;
const HALF_RATIO = 0.5;
const DRAG_SLOP = 10;
const FLING_VELOCITY = 0.5;
const SETTLE_MS = 220;

const Reveal = Schema.Literals(["half", "full"]);

const DragState = Schema.Struct({
  pointerId: Schema.Number,
  startY: Schema.Number,
  startHeight: Schema.Number,
  height: Schema.Number,
  maxHeight: Schema.Number,
  moved: Schema.Boolean,
  samples: Schema.Array(Schema.Struct({ t: Schema.Number, y: Schema.Number })),
});

const QuestionSheetEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  RequestedReveal: { reveal: Reveal },
  Saved: { id: Schema.String, label: Schema.String },
  Cancelled: {},
});

const QuestionSheetMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedClose: {},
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
  Saved: { id: Schema.String, label: Schema.String },
  Cancelled: {},
  SettledClose: { token: Schema.Number },
  ViewportChanged: { viewport: Schema.Number },
  FocusedSheet: {},
  FocusRestored: {},
});

const viewportHeight = (): number =>
  globalThis.visualViewport?.height ?? globalThis.innerHeight ?? 800;

const fullHeight = (): number =>
  Math.max(CLOSED_HEIGHT, Math.round(viewportHeight() - TOP_GAP));

const halfHeight = (): number =>
  Math.max(CLOSED_HEIGHT, Math.round(viewportHeight() * HALF_RATIO));

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const revealHeight = (reveal: typeof Reveal.Type): number =>
  reveal === "full" ? fullHeight() : halfHeight();

const heightOf = (
  open: boolean,
  reveal: typeof Reveal.Type,
  drag: typeof DragState.Type | null
): number => {
  if (drag !== null) {
    return drag.height;
  }
  return open ? revealHeight(reveal) : CLOSED_HEIGHT;
};

const sheetOffsetOf = (height: number): number =>
  Math.max(0, fullHeight() - height);

const sheetProgressOf = (height: number): number => {
  const full = fullHeight();
  return full === 0 ? 0 : clamp(height / full, 0, 1);
};

const FocusTarget = Html.ref("QuestionSheetFocus", "button");

let previousFocus: HTMLElement | null = null;

const emitViewport = (
  queue: Queue.Queue<typeof QuestionSheetMessage.Type, Cause.Done>
): void => {
  Queue.offerUnsafe(
    queue,
    QuestionSheetMessage.ViewportChanged({ viewport: viewportHeight() })
  );
};

const resizeHandler =
  (
    queue: Queue.Queue<typeof QuestionSheetMessage.Type, Cause.Done>
  ): (() => void) =>
  () => {
    emitViewport(queue);
  };

const viewportEvents = (): Stream.Stream<typeof QuestionSheetMessage.Type> =>
  Stream.callback((queue) =>
    Effect.gen(function* listenForViewport() {
      const onResize = resizeHandler(queue);
      globalThis.visualViewport?.addEventListener("resize", onResize);
      window.addEventListener("resize", onResize);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          globalThis.visualViewport?.removeEventListener("resize", onResize);
          window.removeEventListener("resize", onResize);
        })
      );
      yield* Effect.never;
    })
  );

const focusableInSheet = (): readonly HTMLElement[] => {
  const panel = document.querySelector("#question-sheet-panel");
  if (panel === null) {
    return [];
  }
  const selector =
    'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return [...panel.querySelectorAll<HTMLElement>(selector)].filter(
    (element) => element.getClientRects().length > 0
  );
};

const tabHandler = (event: KeyboardEvent): void => {
  if (event.key !== "Tab" || event.defaultPrevented) {
    return;
  }
  const focusable = focusableInSheet();
  const [first] = focusable;
  const last = focusable.at(-1);
  if (first === undefined || last === undefined) {
    return;
  }
  const active = document.activeElement;
  if (event.shiftKey && active === first) {
    last.focus();
  } else if (!event.shiftKey && active === last) {
    first.focus();
  }
};

const focusTrapEvents = (): Stream.Stream<typeof QuestionSheetMessage.Type> =>
  Stream.callback(() =>
    Effect.gen(function* listenForTab() {
      const onKeyDown = tabHandler;
      document.addEventListener("keydown", onKeyDown);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          document.removeEventListener("keydown", onKeyDown);
        })
      );
      yield* Effect.never;
    })
  );

const targetLevel = (
  height: number,
  velocity: number
): "closed" | typeof Reveal.Type => {
  const half = halfHeight();
  const full = fullHeight();
  let level = 0;
  if (height >= (half + full) / 2) {
    level = 2;
  } else if (height >= half / 2) {
    level = 1;
  }
  if (velocity < -FLING_VELOCITY) {
    level = Math.min(2, level + 1);
  }
  if (velocity > FLING_VELOCITY) {
    level = Math.max(0, level - 1);
  }
  if (level === 2) {
    return "full";
  }
  return level === 1 ? "half" : "closed";
};

interface HandleOptions<Msg> {
  readonly title: string;
  readonly closeLabel: string;
  readonly onPressed: (input: {
    pointerId: number;
    y: number;
    t: number;
  }) => Msg;
  readonly onMoved: (input: { pointerId: number; y: number; t: number }) => Msg;
  readonly onReleased: (input: {
    pointerId: number;
    y: number;
    t: number;
  }) => Msg;
  readonly onCancelled: (input: { pointerId: number }) => Msg;
  readonly onClose: Msg;
}

const Handle = <Msg>(h: Html.H<Msg>, options: HandleOptions<Msg>) =>
  h.div
    .class(
      "bg-popover text-popover-foreground flex h-[72px] flex-none items-center gap-1 border-b pr-2 pl-4"
    )
    .children(
      h.div
        .class(
          "flex h-full min-w-0 flex-1 touch-none flex-col justify-center gap-1 select-none"
        )
        .attr("data-slot", "question-sheet-handle")
        .on("pointerdown", ({ pointerId, y }) =>
          options.onPressed({ pointerId, y, t: performance.now() })
        )
        .on("pointermove", ({ pointerId, y }) =>
          options.onMoved({ pointerId, y, t: performance.now() })
        )
        .on("pointerup", ({ pointerId, y }) =>
          options.onReleased({ pointerId, y, t: performance.now() })
        )
        .on("pointercancel", ({ pointerId }) =>
          options.onCancelled({ pointerId })
        )
        .children(
          h.span.class(
            "bg-muted-foreground/70 mx-auto mb-1 block h-1 w-9 rounded-full"
          ),
          h.strong
            .class("truncate text-sm")
            .attr("id", "question-sheet-title")
            .children(options.title)
        ),
      Button(h, {
        element: h.button.ref(FocusTarget),
        variant: "ghost",
        size: "icon-lg",
        class: "shrink-0",
        onPress: options.onClose,
      })
        .attr("data-slot", "question-sheet-close")
        .attr("aria-label", options.closeLabel)
        .children(Icon(h, { icon: X, class: "size-6" }))
    );

interface ContentOptions<Msg> {
  readonly open: boolean;
  readonly visible: boolean;
  readonly questionId: string;
  readonly category: string | undefined;
  readonly onSaved: (input: { id: string; label: string }) => Msg;
  readonly onCancelled: () => Msg;
}

const Content = <Msg>(h: Html.H<Msg>, options: ContentOptions<Msg>) =>
  h.div
    .class("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4")
    .attr("id", "question-sheet-content")
    .attr("hidden", options.visible ? undefined : "")
    .attr("aria-hidden", options.open ? undefined : "true")
    .attr("inert", options.open ? undefined : "")
    .children(
      options.visible
        ? QuestionForm(h, {
            props: {
              questionId: options.questionId || undefined,
              category: options.category,
            },
            onEmit: {
              Saved: ({ id, label }) => options.onSaved({ id, label }),
              Cancelled: () => options.onCancelled(),
            },
          })
        : undefined
    );

const dragPointerEvents = (): Stream.Stream<typeof QuestionSheetMessage.Type> =>
  Stream.callback((queue) =>
    Effect.gen(function* listenForDrag() {
      let pending: PointerEvent | undefined;
      let frame = 0;
      const flush = (): void => {
        frame = 0;
        const event = pending;
        pending = undefined;
        if (event !== undefined) {
          Queue.offerUnsafe(
            queue,
            QuestionSheetMessage.MovedHandle({
              pointerId: event.pointerId,
              y: event.clientY,
              t: performance.now(),
            })
          );
        }
      };
      const onPointer = (event: PointerEvent): void => {
        if (event.type === "pointermove") {
          if (typeof requestAnimationFrame !== "function") {
            Queue.offerUnsafe(
              queue,
              QuestionSheetMessage.MovedHandle({
                pointerId: event.pointerId,
                y: event.clientY,
                t: performance.now(),
              })
            );
            return;
          }
          pending = event;
          if (frame === 0) {
            frame = requestAnimationFrame(flush);
          }
          return;
        }
        if (frame !== 0) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
        pending = undefined;
        if (event.type === "pointerup") {
          Queue.offerUnsafe(
            queue,
            QuestionSheetMessage.ReleasedHandle({
              pointerId: event.pointerId,
              y: event.clientY,
              t: performance.now(),
            })
          );
        } else {
          Queue.offerUnsafe(
            queue,
            QuestionSheetMessage.CancelledHandle({
              pointerId: event.pointerId,
            })
          );
        }
      };

      window.addEventListener("pointermove", onPointer);
      window.addEventListener("pointerup", onPointer);
      window.addEventListener("pointercancel", onPointer);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          window.removeEventListener("pointermove", onPointer);
          window.removeEventListener("pointerup", onPointer);
          window.removeEventListener("pointercancel", onPointer);
          if (frame !== 0) {
            cancelAnimationFrame(frame);
          }
        })
      );
      yield* Effect.never;
    })
  );

const closeSettled = (
  token: number
): Stream.Stream<typeof QuestionSheetMessage.Type> =>
  Stream.callback((queue) =>
    Effect.gen(function* settleClose() {
      yield* Effect.sleep(`${SETTLE_MS} millis`);
      Queue.offerUnsafe(queue, QuestionSheetMessage.SettledClose({ token }));
      yield* Effect.never;
    })
  );

const QuestionSheetBase = Html.component({
  name: "QuestionSheet",
  props: Schema.Struct({
    open: Schema.Boolean,
    reveal: Reveal,
    questionId: Schema.String,
    label: Schema.String,
    category: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    drag: Schema.NullOr(DragState),
    closing: Schema.Boolean,
    closeToken: Schema.Number,
    viewport: Schema.Number,
  }),
  message: QuestionSheetMessage,
  events: QuestionSheetEvents,
}).make({
  init: () => ({
    language: currentLanguage(),
    drag: null,
    closing: false,
    closeToken: 0,
    viewport: viewportHeight(),
  }),
  update: ($, message) =>
    QuestionSheetMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedClose: () =>
        $.evolve({
          closing: true,
          closeToken: $.model.closeToken + 1,
        }).emit(QuestionSheetEvents.RequestedClose()),
      PressedHandle: ({ pointerId, y, t }) => {
        if ($.model.drag !== null) {
          return $.model;
        }
        const maxHeight = fullHeight();
        const startHeight = $.props.open
          ? revealHeight($.props.reveal)
          : CLOSED_HEIGHT;
        return $.evolve({
          closing: false,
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
      MovedHandle: ({ pointerId, y, t }) => {
        const { drag } = $.model;
        if (drag === null || drag.pointerId !== pointerId) {
          return $.model;
        }
        const delta = drag.startY - y;
        return $.evolve({
          drag: {
            ...drag,
            height: clamp(
              drag.startHeight + delta,
              CLOSED_HEIGHT,
              drag.maxHeight
            ),
            moved: drag.moved || Math.abs(delta) > DRAG_SLOP,
            samples: [...drag.samples, { t, y }].slice(-8),
          },
        });
      },
      ReleasedHandle: ({ pointerId, y, t }) => {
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
          drag.startHeight + drag.startY - y,
          CLOSED_HEIGHT,
          drag.maxHeight
        );
        const target = targetLevel(finalHeight, velocity);
        const settled = $.evolve({
          drag: null,
          closing: target === "closed",
          closeToken:
            target === "closed" ? $.model.closeToken + 1 : $.model.closeToken,
        });
        if (target === "closed") {
          return settled.emit(QuestionSheetEvents.RequestedClose());
        }
        return settled.emit(
          QuestionSheetEvents.RequestedReveal({ reveal: target })
        );
      },
      CancelledHandle: ({ pointerId }) =>
        $.model.drag?.pointerId === pointerId
          ? $.evolve({ drag: null })
          : $.model,
      Saved: ({ id, label }) =>
        $.evolve({
          closing: true,
          closeToken: $.model.closeToken + 1,
        }).emit(QuestionSheetEvents.Saved({ id, label })),
      Cancelled: () =>
        $.evolve({
          closing: true,
          closeToken: $.model.closeToken + 1,
        }).emit(QuestionSheetEvents.Cancelled()),
      SettledClose: ({ token }) =>
        $.model.closing && $.model.closeToken === token
          ? $.evolve({ closing: false })
          : $.model,
      ViewportChanged: ({ viewport }) =>
        viewport === $.model.viewport ? $.model : $.evolve({ viewport }),
      FocusedSheet: () =>
        $.run(HtmlCommand.focus(FocusTarget, () => Component.noop)),
      FocusRestored: () => $.model,
    }),
  subscriptions: ({ model, props }) => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          QuestionSheetMessage.ChangedLanguage({ language })
        )
      )
    ),
    ...(props.open && model.drag === null
      ? [
          HtmlSubscription.onDocument("keydown", ({ key, defaultPrevented }) =>
            !defaultPrevented && key === "Escape"
              ? QuestionSheetMessage.RequestedClose()
              : undefined
          ),
        ]
      : []),
    Subscription.make("viewport", viewportEvents()),
    Subscription.make("focus", props.open, (open) =>
      Stream.fromEffect(
        Effect.sync(() => {
          if (open) {
            previousFocus =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            return QuestionSheetMessage.FocusedSheet();
          }
          previousFocus?.focus();
          previousFocus = null;
          return QuestionSheetMessage.FocusRestored();
        })
      )
    ),
    ...(props.open ? [Subscription.make("focusTrap", focusTrapEvents())] : []),
    ...(model.drag === null
      ? []
      : [Subscription.make("drag", dragPointerEvents())]),
    ...(model.closing
      ? [Subscription.make("close", closeSettled(model.closeToken))]
      : []),
  ],
  view: (h, model) => {
    const t = (key: string): string => translate(model.language, key);
    const { open, reveal } = h.props;
    const dragging = model.drag !== null;
    const visible = open || dragging || model.closing;
    const height = heightOf(open, reveal, model.drag);
    const progress = sheetProgressOf(height);
    const title = t(
      h.props.questionId ? "custom.editQuestion" : "custom.newQuestion"
    );

    return h.div.class("contents").children(
      visible
        ? h.div
            .class(
              cn(
                "fixed inset-0 z-30 bg-black/50",
                progress > 0 ? "pointer-events-auto" : "pointer-events-none"
              )
            )
            .attr("data-slot", "question-sheet-backdrop")
            .attr("data-dragging", dragging ? "" : undefined)
            .attr("aria-hidden", "true")
            .style({ opacity: String(progress) })
            .on("click", QuestionSheetMessage.RequestedClose())
        : undefined,
      h.section
        .class(
          cn(
            "question-sheet bg-popover text-popover-foreground fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-b-0",
            visible ? "shadow-[0_-18px_40px_rgb(0_0_0/0.24)]" : "shadow-none"
          )
        )
        .attr("data-slot", "question-sheet")
        .attr("id", "question-sheet-panel")
        .attr("data-reveal", reveal)
        .attr("data-dragging", dragging ? "" : undefined)
        .attr("data-open", open ? "" : undefined)
        .attr("role", open ? "dialog" : undefined)
        .attr("aria-modal", open ? "true" : undefined)
        .attr("aria-labelledby", open ? "question-sheet-title" : undefined)
        .attr("aria-hidden", open ? undefined : "true")
        .attr("inert", open ? undefined : "")
        .style({
          height: `${fullHeight()}px`,
          "--sheet-y": `${sheetOffsetOf(height)}px`,
        })
        .children(
          Handle(h, {
            title,
            closeLabel: t("custom.closeEditQuestion"),
            onPressed: QuestionSheetMessage.PressedHandle,
            onMoved: QuestionSheetMessage.MovedHandle,
            onReleased: QuestionSheetMessage.ReleasedHandle,
            onCancelled: QuestionSheetMessage.CancelledHandle,
            onClose: QuestionSheetMessage.RequestedClose(),
          }),
          Content(h, {
            open,
            visible,
            questionId: h.props.questionId,
            category: h.props.category,
            onSaved: QuestionSheetMessage.Saved,
            onCancelled: QuestionSheetMessage.Cancelled,
          }),
          open ? h.div.class("hidden").onMount(LockPageScroll({})) : undefined
        )
    );
  },
});

export const QuestionSheet = QuestionSheetBase;
