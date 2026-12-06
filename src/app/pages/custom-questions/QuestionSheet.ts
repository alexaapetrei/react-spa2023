import { Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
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
const HALF_RATIO = 0.67;
const DRAG_SLOP = 10;
const FLING_VELOCITY = 0.5;
const SETTLE_MS = 220;
const KEYBOARD_THRESHOLD = 120;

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
  FormState: { saving: Schema.Boolean, ready: Schema.Boolean },
  RanFormCommand: { kind: Schema.Literals(["submit", "cancel"]) },
  ClearedCommand: {},
  FocusRestored: {},
});

const viewportHeight = (): number =>
  globalThis.visualViewport?.height ?? globalThis.innerHeight ?? 800;

const keyboardInset = (): number => {
  const viewport = globalThis.visualViewport;
  if (viewport === undefined || viewport === null) {
    return 0;
  }
  return Math.max(
    0,
    Math.round(globalThis.innerHeight - viewport.height - viewport.offsetTop)
  );
};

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

interface SheetHeaderOptions<Msg> {
  readonly title: string;
  readonly resizeLabel: string;
  readonly saveLabel: string;
  readonly closeLabel: string;
  readonly saveDisabled: boolean;
  readonly onSave: Msg;
  readonly onClose: Msg;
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
}

const emptyIf = (on: boolean): string | undefined => (on ? "" : undefined);

const saveLabelOf = (t: (key: string) => string, questionId: string): string =>
  questionId === "" ? t("custom.save") : t("custom.update");

const SheetHeader = <Msg>(h: Html.H<Msg>, options: SheetHeaderOptions<Msg>) =>
  h.div
    .class(
      "bg-popover text-popover-foreground flex h-14 flex-none items-center gap-2 border-b pr-2 pl-4"
    )
    .attr("data-slot", "question-sheet-header")
    .children(
      Button(h, {
        variant: "outline",
        size: "sm",
        props: { disabled: options.saveDisabled },
        onPress: options.onSave,
      }).children(options.saveLabel),
      h.strong
        .class("sr-only")
        .attr("id", "question-sheet-title")
        .children(options.title),
      h.button
        .class(
          "text-muted-foreground hover:text-foreground flex h-full min-w-20 flex-1 touch-none items-center justify-center select-none"
        )
        .attr("type", "button")
        .attr("data-slot", "question-sheet-handle")
        .attr("aria-label", options.resizeLabel)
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
          h.span.class("bg-muted-foreground/70 block h-1 w-9 rounded-full")
        ),
      Button(h, {
        variant: "outline",
        size: "icon",
        class: "size-11",
        onPress: options.onClose,
      })
        .attr("data-slot", "question-sheet-close")
        .attr("aria-label", options.closeLabel)
        .children(Icon(h, { icon: X, class: "size-6" }))
    );

interface ContentOptions<Msg> {
  readonly open: boolean;
  readonly visible: boolean;
  readonly height: number;
  readonly hideActions: boolean;
  readonly commandKind: "submit" | "cancel" | undefined;
  readonly commandSeq: number;
  readonly onFormState: (state: {
    readonly saving: boolean;
    readonly ready: boolean;
  }) => Msg;
  readonly onCommandApplied: () => Msg;
  readonly questionId: string;
  readonly category: string | undefined;
  readonly onSaved: (input: { id: string; label: string }) => Msg;
  readonly onCancelled: () => Msg;
}

const HEADER_HEIGHT = 56;

const Content = <Msg>(h: Html.H<Msg>, options: ContentOptions<Msg>) =>
  h.div
    .class(
      "min-h-0 flex-none overflow-y-auto overscroll-contain px-4 pt-4 pb-40"
    )
    .style({
      height: `${Math.max(0, options.height - HEADER_HEIGHT)}px`,
    })
    .attr("id", "question-sheet-content")
    .attr("hidden", options.visible ? undefined : "")
    .attr("aria-hidden", options.open ? undefined : "true")
    .attr("inert", options.open ? undefined : "")
    .children(
      options.visible || options.questionId !== ""
        ? QuestionForm(h, {
            props: {
              questionId: options.questionId || undefined,
              category: options.category,
              hideActions: options.hideActions,
              commandKind: options.commandKind,
              commandSeq: options.commandSeq,
            },
            onEmit: {
              Saved: ({ id, label }) => options.onSaved({ id, label }),
              Cancelled: () => options.onCancelled(),
              FormState: (state) => options.onFormState(state),
              CommandApplied: () => options.onCommandApplied(),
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
    formSaving: Schema.Boolean,
    formReady: Schema.Boolean,
    keyboardOpen: Schema.Boolean,
    revealBeforeKeyboard: Schema.NullOr(Schema.Literals(["half", "full"])),
    commandKind: Schema.NullOr(Schema.Literals(["submit", "cancel"])),
    commandSeq: Schema.Number,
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
    formSaving: false,
    formReady: false,
    keyboardOpen: false,
    revealBeforeKeyboard: null,
    commandKind: null,
    commandSeq: 0,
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
      ViewportChanged: ({ viewport }) => {
        if (viewport === $.model.viewport) {
          return $.model;
        }
        const shrunk = viewport < $.model.viewport - KEYBOARD_THRESHOLD;
        const grown = viewport > $.model.viewport + KEYBOARD_THRESHOLD;
        if (shrunk && $.props.open && !$.model.keyboardOpen) {
          return $.evolve({
            viewport,
            keyboardOpen: true,
            revealBeforeKeyboard: $.props.reveal,
          }).emit(QuestionSheetEvents.RequestedReveal({ reveal: "full" }));
        }
        if (grown && $.model.keyboardOpen) {
          return $.evolve({
            viewport,
            keyboardOpen: false,
            revealBeforeKeyboard: null,
          }).emit(
            QuestionSheetEvents.RequestedReveal({
              reveal: $.model.revealBeforeKeyboard ?? "half",
            })
          );
        }
        return $.evolve({ viewport });
      },
      FormState: ({ saving, ready }) =>
        $.evolve({ formSaving: saving, formReady: ready }),
      RanFormCommand: ({ kind }) =>
        $.evolve({
          commandKind: kind,
          commandSeq: $.model.commandSeq + 1,
        }),
      ClearedCommand: () => $.evolve({ commandKind: null }),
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
            return QuestionSheetMessage.FocusRestored();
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
          bottom: `${keyboardInset()}px`,
        })
        .attr("data-keyboard", emptyIf(model.keyboardOpen))
        .children(
          SheetHeader(h, {
            title,
            resizeLabel: t("common.resize"),
            saveLabel: saveLabelOf(t, h.props.questionId),
            closeLabel: t("custom.closeEditQuestion"),
            saveDisabled: !model.formReady || model.formSaving,
            onSave: QuestionSheetMessage.RanFormCommand({ kind: "submit" }),
            onClose: QuestionSheetMessage.RanFormCommand({ kind: "cancel" }),
            onPressed: QuestionSheetMessage.PressedHandle,
            onMoved: QuestionSheetMessage.MovedHandle,
            onReleased: QuestionSheetMessage.ReleasedHandle,
            onCancelled: QuestionSheetMessage.CancelledHandle,
          }),
          Content(h, {
            open,
            visible,
            height: open || dragging ? height : fullHeight(),
            hideActions: true,
            commandKind: model.commandKind ?? undefined,
            commandSeq: model.commandSeq,
            onFormState: (state) => QuestionSheetMessage.FormState(state),
            onCommandApplied: () => QuestionSheetMessage.ClearedCommand(),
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
