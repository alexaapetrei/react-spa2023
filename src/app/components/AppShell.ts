import {
  Component,
  Command,
  Mount,
  Router,
  Subscription,
  UiSchema,
} from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { PanelLeft, PanelRight } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Queue, Schema, Stream } from "effect";
import type * as Cause from "effect/Cause";

import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CategoryCountsQuery,
  categoryCountsOf,
} from "@/app/queries/CategoryCounts.ts";
import { AppRoute } from "@/app/routes.ts";
import { drawerClosed, drawerOpened } from "@/app/services/haptics.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import {
  RESOLVED_THEMES,
  THEMES,
  ThemeService,
  currentResolvedTheme,
  currentTheme,
} from "@/app/services/theme.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { categoryLabel } from "@/lib/categories";
import { labelFor, labelOf } from "@/lib/db/categories";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { CategorySheet } from "../pages/custom-questions/CategorySheet.ts";
import { corpusQuestionCount } from "../pages/custom-questions/counts.ts";
import { AppSidebarLeft } from "./AppSidebarLeft.ts";
import { AppSidebarRight } from "./AppSidebarRight.ts";
import { ChangeLanguage } from "./ChangeLanguage.ts";
import { ChangeTheme } from "./ChangeTheme.ts";
import { selectedCategoryOf } from "./drawer/category.ts";
import { linearEasing, settleDurationMs } from "./drawer/ease.ts";
import {
  SWIPE_THRESHOLD,
  blocksDrawerSwipe,
  isClosingSwipe,
  isMobileViewport,
  openSideOf,
  mobilePanelWidth,
  rubberBand,
  swipeCommit,
  swipeSideOf,
  swipeTravel,
  velocityOver,
} from "./swipe.ts";

export const AppShellMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedTheme: { theme: Schema.Literals(THEMES) },
  ChangedResolvedTheme: { resolved: Schema.Literals(RESOLVED_THEMES) },
  ToggledSidebar: {},
  ToggledRightRail: {},
  RequestedLanguageSidebarLeft: { language: Schema.Literals(LANGUAGES) },
  RequestedThemeSidebarLeft: { theme: Schema.Literals(THEMES) },
  DismissedNavigationSidebarLeft: {},
  RequestedToggleSidebarLeft: {},
  DismissedNavigationSidebarRight: {},
  PressedSwipe: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
    pointerType: Schema.String,
    t: Schema.Number,
  },
  MovedSwipe: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  EndedSwipe: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  CancelledSwipe: { pointerId: Schema.Number },
  PressedSwipeOnPanel: {
    side: Schema.Literals(["left", "right"]),
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  SettledSwipe: { t: Schema.Number },
  PressedCategoryTrigger: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  MovedCategoryTrigger: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  ReleasedCategoryTrigger: {
    pointerId: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  CancelledCategoryTrigger: { pointerId: Schema.Number },
  ToggledCategorySheet: { pointerId: Schema.Number },
  ClosedCategorySheet: {},
  SelectedCategory: { id: Schema.String },
});

type ShellMessage = typeof AppShellMessage.Type;

type ShellQueue = Queue.Queue<ShellMessage, Cause.Done>;

const offerMove = (queue: ShellQueue, event: PointerEvent): void => {
  Queue.offerUnsafe(
    queue,
    AppShellMessage.MovedSwipe({
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      t: Date.now(),
    })
  );
};

const offerEnd = (queue: ShellQueue, event: PointerEvent): void => {
  Queue.offerUnsafe(
    queue,
    AppShellMessage.EndedSwipe({
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      t: Date.now(),
    })
  );
};

const offerCancel = (queue: ShellQueue, event: PointerEvent): void => {
  Queue.offerUnsafe(
    queue,
    AppShellMessage.CancelledSwipe({ pointerId: event.pointerId })
  );
};

const pointerHandlerFor =
  (queue: ShellQueue) =>
  (event: PointerEvent): void => {
    if (event.type === "pointermove") {
      offerMove(queue, event);
      return;
    }
    if (event.type === "pointerup") {
      offerEnd(queue, event);
      return;
    }
    offerCancel(queue, event);
  };

const settleEvents = (ms: number): Stream.Stream<ShellMessage> =>
  Stream.callback<ShellMessage>((queue) =>
    Effect.gen(function* settleAfterTransition() {
      yield* Effect.sleep(`${ms} millis`);
      Queue.offerUnsafe(queue, AppShellMessage.SettledSwipe({ t: Date.now() }));
      yield* Effect.never;
    })
  );

const CATEGORY_BOTTOM_GAP = 16;
const CATEGORY_DRAG_SLOP = 10;
const CATEGORY_FLING_VELOCITY = 0.5;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const categoryQuestionTotal = (
  id: string | undefined,
  counts: readonly { readonly id: string; readonly count: number }[]
): number => {
  if (id === undefined) {
    return 0;
  }
  const custom = counts.find((count) => count.id === id)?.count ?? 0;
  return corpusQuestionCount(id) + custom;
};

const CategoryDrag = Schema.Struct({
  pointerId: Schema.Number,
  startY: Schema.Number,
  startHeight: Schema.Number,
  height: Schema.Number,
  maxHeight: Schema.Number,
  moved: Schema.Boolean,
  samples: Schema.Array(Schema.Struct({ t: Schema.Number, y: Schema.Number })),
});

type CategoryDrag = typeof CategoryDrag.Type;

const CategoryReveal = Schema.Literals(["closed", "half", "full"]);

type CategoryReveal = typeof CategoryReveal.Type;

const categoryFullHeight = (): number =>
  Math.max(
    0,
    Math.round((globalThis.innerHeight || 800) - CATEGORY_BOTTOM_GAP)
  );

const categoryHalfHeight = (): number =>
  Math.max(0, Math.round((globalThis.innerHeight || 800) / 2));

const categoryHeightOf = (
  reveal: CategoryReveal,
  drag: CategoryDrag | null
): number => {
  if (drag !== null) {
    return drag.height;
  }
  if (reveal === "full") {
    return categoryFullHeight();
  }
  return reveal === "half" ? categoryHalfHeight() : 0;
};

const categoryExpandedOf = (
  route: AppRoute,
  reveal: CategoryReveal,
  drag: CategoryDrag | null
): boolean =>
  route._tag === "CustomQuestions" &&
  (reveal !== "closed" || (drag !== null && drag.height > 0));

interface SwipeState {
  readonly side: "left" | "right";
  readonly offset: number;
  readonly progress: number;
  readonly settling: boolean;
  readonly velocity: number;
  readonly settleMs: number;
}

const drawerProgressOf = (
  swipe: SwipeState | null,
  mobileOpen: boolean
): number => {
  if (swipe !== null) {
    return swipe.progress / mobilePanelWidth();
  }
  return mobileOpen ? 1 : 0;
};

const swipePointerEvents = (): Stream.Stream<ShellMessage> =>
  Stream.callback<ShellMessage>((queue) =>
    Effect.gen(function* listenForPointer() {
      const onPointer = pointerHandlerFor(queue);

      window.addEventListener("pointermove", onPointer);
      window.addEventListener("pointerup", onPointer);
      window.addEventListener("pointercancel", onPointer);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          window.removeEventListener("pointermove", onPointer);
          window.removeEventListener("pointerup", onPointer);
          window.removeEventListener("pointercancel", onPointer);
        })
      );
      yield* Effect.never;
    })
  );

const categoryDragPointerEvents = (): Stream.Stream<ShellMessage> =>
  Stream.callback<ShellMessage>((queue) =>
    Effect.gen(function* listenForCategoryPointer() {
      // eslint-disable-next-line unicorn/consistent-function-scoping
      const move = (event: PointerEvent): void => {
        Queue.offerUnsafe(
          queue,
          AppShellMessage.MovedCategoryTrigger({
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
          AppShellMessage.ReleasedCategoryTrigger({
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
          AppShellMessage.CancelledCategoryTrigger({
            pointerId: event.pointerId,
          })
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

const LockPageScroll = Mount.make("LockPageScroll", {}, () =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const { scrollY } = window;
      const { style } = document.body;
      const previous = {
        position: style.position,
        top: style.top,
        left: style.left,
        right: style.right,
        width: style.width,
        overflow: style.overflow,
      };
      Object.assign(style, {
        position: "fixed",
        top: `-${scrollY}px`,
        left: "0",
        right: "0",
        width: "100%",
        overflow: "hidden",
      });
      return { previous, scrollY };
    }),
    ({ previous, scrollY }) =>
      Effect.sync(() => {
        Object.assign(document.body.style, previous);
        window.scrollTo(0, scrollY);
      })
  ).pipe(Effect.as(Component.noop))
);

const questionOf = (
  route: AppRoute
): { readonly categoria: string; readonly nr: number } | undefined => {
  if (route._tag === "Retake" || route._tag === "Categoria") {
    return {
      categoria: route.params.categoria.toLowerCase(),
      nr: Number(route.params.nr),
    };
  }
  return undefined;
};

const overlayShadow = (edge: "left" | "right" | undefined): string => {
  if (edge === undefined) {
    return "none";
  }
  return "var(--sidebar-overlay-shadow, none)";
};

const glowEdgeOf = (
  leftOpen: boolean,
  rightOpen: boolean
): "left" | "right" | undefined => {
  if (leftOpen) {
    return "left";
  }
  if (rightOpen) {
    return "right";
  }
  return undefined;
};

const headerTitle = (
  language: Language,
  route: AppRoute,
  categoryLabelText?: string
): string => {
  if (route._tag === "Retake") {
    return `${categoryLabelText ?? categoryLabel(route.params.categoria)} · ${translate(
      language,
      "nav.retake"
    )}`;
  }
  if (route._tag === "Categoria") {
    return `${categoryLabelText ?? categoryLabel(route.params.categoria)} · ${translate(
      language,
      "common.question"
    )} ${Number(route.params.nr) + 1}`;
  }
  if (route._tag === "CustomQuestions") {
    return translate(language, "nav.myQuestions");
  }
  if (route._tag === "Sets") {
    return translate(language, "nav.sets");
  }
  return translate(language, "common.home");
};

const ShellHeader = (
  h: Html.H<ShellMessage>,
  options: {
    readonly language: Language;
    readonly title: string;
    readonly hasProgress: boolean;
    readonly categoryTrigger?:
      | {
          readonly open: boolean;
          readonly label: string;
          readonly count: string;
        }
      | undefined;
  }
) =>
  h.header
    .class(
      "bg-background/95 sticky top-0 z-30 flex h-14 shrink-0 items-center border-b px-3 backdrop-blur"
    )
    .children(
      h.div.class("flex min-w-0 flex-1 items-center gap-2").children(
        Button(h, {
          variant: "ghost",
          size: "icon-sm",
          class: "-ml-1",
          onPress: AppShellMessage.ToggledSidebar(),
        })
          .attr("data-sidebar", "trigger")
          .attr("aria-label", translate(options.language, "common.menu"))
          .children(Icon(h, { icon: PanelLeft })),
        h.h1.class("truncate text-sm font-medium").children(options.title)
      ),
      options.categoryTrigger === undefined
        ? undefined
        : h.div
            .class(
              "border-border/70 -mr-1 ml-1 flex h-full min-w-0 max-w-[58%] shrink items-center border-l pl-2"
            )
            .children(
              h.button
                .class(
                  "text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 flex h-11 min-w-0 touch-none items-center gap-2 rounded-lg px-1.5 text-left outline-none select-none focus-visible:ring-3 lg:hidden"
                )
                .attr("type", "button")
                .attr("data-slot", "category-trigger")
                .attr(
                  "aria-label",
                  translate(
                    options.language,
                    options.categoryTrigger.open
                      ? "custom.closeCategories"
                      : "custom.openCategories"
                  )
                )
                .attr(
                  "aria-expanded",
                  options.categoryTrigger.open ? "true" : "false"
                )
                .attr("aria-controls", "category-sheet-panel")
                .on(
                  "pointerdown",
                  ({ pointerId, y }) =>
                    AppShellMessage.PressedCategoryTrigger({
                      pointerId,
                      y,
                      t: performance.now(),
                    }),
                  { capturePointer: true }
                )
                .on("pointermove", ({ pointerId, y }) =>
                  AppShellMessage.MovedCategoryTrigger({
                    pointerId,
                    y,
                    t: performance.now(),
                  })
                )
                .on("pointerup", ({ pointerId, y }) =>
                  AppShellMessage.ReleasedCategoryTrigger({
                    pointerId,
                    y,
                    t: performance.now(),
                  })
                )
                .on("pointercancel", ({ pointerId }) =>
                  AppShellMessage.CancelledCategoryTrigger({ pointerId })
                )
                .on("click", ({ pointerId }) =>
                  AppShellMessage.ToggledCategorySheet({ pointerId })
                )
                .children(
                  h.span
                    .class("flex min-w-0 flex-1 flex-col leading-tight")
                    .children(
                      h.span
                        .class("text-foreground truncate text-xs font-semibold")
                        .children(options.categoryTrigger.label),
                      h.span
                        .class("text-muted-foreground truncate text-[0.68rem]")
                        .children(options.categoryTrigger.count)
                    ),
                  h.span.class(
                    "bg-muted-foreground/70 block h-1 w-4 shrink-0 rounded-full"
                  )
                )
            ),
      options.hasProgress
        ? Button(h, {
            variant: "ghost",
            size: "icon-sm",
            class: "ml-auto",
            onPress: AppShellMessage.ToggledRightRail(),
          })
            .attr(
              "aria-label",
              translate(options.language, "nav.toggleProgress")
            )
            .attr("title", translate(options.language, "nav.toggleProgress"))
            .children(Icon(h, { icon: PanelRight }))
        : undefined
    );

const MobileOverlay = (
  h: Html.H<ShellMessage>,
  leftOpen: boolean,
  progress: number,
  settling: boolean,
  settleMs: number
) =>
  h.div
    .class(
      cn(
        "drawer-overlay z-30 md:hidden",
        leftOpen
          ? "fixed inset-y-0 right-0 left-72"
          : "fixed inset-y-0 right-72 left-0",
        progress >= 1 ? "pointer-events-auto" : "pointer-events-none"
      )
    )
    .style({
      opacity: String(progress),
      transition: settling
        ? `opacity ${settleMs}ms cubic-bezier(0.2, 0.8, 0.2, 1)`
        : "none",
    })
    .attr("data-slot", "sidebar-overlay")
    .on("pointerdown", ({ pointerId, x, y, pointerType }) =>
      AppShellMessage.PressedSwipe({
        pointerId,
        x,
        y,
        pointerType,
        t: Date.now(),
      })
    )
    .on("pointermove", ({ pointerId, x, y }) =>
      AppShellMessage.MovedSwipe({ pointerId, x, y, t: Date.now() })
    )
    .on("pointerup", ({ pointerId, x, y }) =>
      AppShellMessage.EndedSwipe({ pointerId, x, y, t: Date.now() })
    )
    .on("pointercancel", ({ pointerId }) =>
      AppShellMessage.CancelledSwipe({ pointerId })
    )
    .on("click", () =>
      leftOpen
        ? AppShellMessage.DismissedNavigationSidebarLeft()
        : AppShellMessage.DismissedNavigationSidebarRight()
    );

const signedOffsetOf = (
  swipe: SwipeState | null,
  leftOpen: boolean,
  rightOpen: boolean
): number => {
  if (swipe !== null) {
    return swipe.side === "left" ? swipe.offset : -swipe.offset;
  }
  if (leftOpen) {
    return mobilePanelWidth();
  }
  if (rightOpen) {
    return -mobilePanelWidth();
  }
  return 0;
};

const drawerMotionStyle = (signedOffset: number, swipe: SwipeState | null) => {
  const resting = { "--drawer-x": `${signedOffset}px` };
  if (swipe === null) {
    return resting;
  }
  if (swipe.settling) {
    return {
      ...resting,
      "--drawer-duration": `${swipe.settleMs}ms`,
      "--drawer-ease": linearEasing(swipe.velocity),
    };
  }
  return { ...resting, "--drawer-duration": "0ms" };
};

const drawerSideOf = (leftOpen: boolean, rightOpen: boolean): string => {
  if (leftOpen) {
    return "left";
  }
  return rightOpen ? "right" : "closed";
};

const drawerOverlayOf = (
  h: Html.H<ShellMessage>,
  swipe: SwipeState | null,
  mobileOpenLeft: boolean,
  mobileOpenRight: boolean
) => {
  const progress = drawerProgressOf(swipe, mobileOpenLeft || mobileOpenRight);
  if (progress > 0 || swipe !== null) {
    return MobileOverlay(
      h,
      mobileOpenLeft || swipe?.side === "left",
      progress,
      swipe?.settling === true,
      swipe?.settleMs ?? 0
    );
  }
};

const elementAt = (x: number, y: number): Element | null =>
  typeof document.elementFromPoint === "function"
    ? document.elementFromPoint(x, y)
    : null;

const AppShellBase = Html.component({
  name: "AppShell",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    theme: Schema.Literals(THEMES),
    resolved: Schema.Literals(RESOLVED_THEMES),
    leftCollapsed: Schema.Boolean,
    rightCollapsed: Schema.Boolean,
    leftMobileOpen: Schema.Boolean,
    rightMobileOpen: Schema.Boolean,
    swipe: Schema.NullOr(
      Schema.Struct({
        side: Schema.Literals(["left", "right"]),
        offset: Schema.Number,
        progress: Schema.Number,
        settling: Schema.Boolean,
        settledAt: Schema.Number,
        velocity: Schema.Number,
        settleMs: Schema.Number,
      })
    ),
    drag: Schema.NullOr(
      Schema.Struct({
        pointerId: Schema.Number,
        x: Schema.Number,
        y: Schema.Number,
        side: Schema.NullOr(Schema.Literals(["left", "right"])),
        closing: Schema.Boolean,
        moved: Schema.Boolean,
        fromPanel: Schema.Boolean,
        samples: Schema.Array(
          Schema.Struct({ t: Schema.Number, x: Schema.Number })
        ),
      })
    ),
    categoryReveal: CategoryReveal,
    categoryDrag: Schema.NullOr(CategoryDrag),
    suppressCategoryPointerId: Schema.NullOr(Schema.Number),
  }),
  message: AppShellMessage,
  slots: ["content"],
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
    categoryCounts: {
      query: CategoryCountsQuery,
      args: () => ({}),
    },
  },
  restore: (model) => ({
    ...model,
    drag: null,
    swipe: null,
    leftMobileOpen: false,
    rightMobileOpen: false,
    categoryReveal: "closed" as const,
    categoryDrag: null,
    suppressCategoryPointerId: null,
  }),
}).make({
  init: () => ({
    language: currentLanguage(),
    theme: currentTheme(),
    resolved: currentResolvedTheme(),
    leftCollapsed: false,
    rightCollapsed: false,
    leftMobileOpen: false,
    rightMobileOpen: false,
    swipe: null,
    drag: null,
    categoryReveal: "closed",
    categoryDrag: null,
    suppressCategoryPointerId: null,
  }),
  update: ($, message) =>
    AppShellMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedTheme: ({ theme }) => $.evolve({ theme }),
      ChangedResolvedTheme: ({ resolved }) => $.evolve({ resolved }),
      ToggledSidebar: () =>
        isMobileViewport()
          ? ($.model.leftMobileOpen ? drawerClosed() : drawerOpened(),
            $.evolve({
              leftMobileOpen: (open) => !open,
              rightMobileOpen: () => false,
            }))
          : $.evolve({ leftCollapsed: (collapsed) => !collapsed }),
      ToggledRightRail: () =>
        isMobileViewport()
          ? ($.model.rightMobileOpen ? drawerClosed() : drawerOpened(),
            $.evolve({
              rightMobileOpen: (open) => !open,
              leftMobileOpen: () => false,
            }))
          : $.evolve({ rightCollapsed: (collapsed) => !collapsed }),
      RequestedLanguageSidebarLeft: ({ language }) =>
        language === $.model.language
          ? $.model
          : $.run(ChangeLanguage.make({ language })),
      RequestedThemeSidebarLeft: ({ theme }) =>
        theme === $.model.theme ? $.model : $.run(ChangeTheme.make({ theme })),
      DismissedNavigationSidebarLeft: () =>
        $.evolve({ leftMobileOpen: false, swipe: () => null }),
      RequestedToggleSidebarLeft: () =>
        isMobileViewport()
          ? $.evolve({ leftMobileOpen: (open) => !open })
          : $.evolve({ leftCollapsed: (collapsed) => !collapsed }),
      DismissedNavigationSidebarRight: () =>
        $.evolve({ rightMobileOpen: false, swipe: () => null }),
      PressedSwipe: ({ pointerId, x, y, pointerType, t }) =>
        pointerType === "touch" &&
        isMobileViewport() &&
        ($.model.drag === null || $.model.drag.pointerId === pointerId)
          ? $.evolve({
              drag: () => ({
                pointerId,
                x,
                y,
                side: null,
                closing: false,
                moved: false,
                fromPanel: false,
                samples: [{ t, x }],
              }),
            })
          : $.model,
      MovedSwipe: ({ pointerId, x, y, t }) => {
        const { drag } = $.model;
        if (drag === null || drag.pointerId !== pointerId) {
          return $.model;
        }

        const dx = x - drag.x;
        const dy = y - drag.y;
        const openSide = openSideOf(
          $.model.leftMobileOpen,
          $.model.rightMobileOpen
        );
        const moved = drag.moved || Math.hypot(dx, dy) > SWIPE_THRESHOLD;
        const side = openSide ?? drag.side ?? swipeSideOf(dx, dy);
        if (
          side === undefined ||
          (side === "right" && questionOf($.props.route) === undefined)
        ) {
          return drag.moved === moved
            ? $.model
            : $.evolve({ drag: () => ({ ...drag, moved }) });
        }
        if (openSide !== undefined && !isClosingSwipe(openSide, dx)) {
          return $.model;
        }

        const closing = openSide !== undefined;
        const panelWidth = mobilePanelWidth();
        const travel = swipeTravel(dx, side, closing);
        const offset = rubberBand(
          closing ? panelWidth - travel : travel,
          panelWidth
        );
        return $.evolve({
          drag: () => ({
            ...drag,
            side,
            closing,
            samples: [...drag.samples, { t, x }].slice(-12),
          }),
          swipe: () => ({
            side,
            offset,
            progress: Math.min(panelWidth, Math.max(0, offset)),
            settling: false,
            settledAt: 0,
            velocity: 0,
            settleMs: 0,
          }),
        });
      },
      EndedSwipe: ({ pointerId, t }) => {
        const { drag } = $.model;
        if (drag === null || drag.pointerId !== pointerId) {
          return $.model;
        }
        const { side } = drag;
        if (side === null) {
          return $.evolve({ drag: () => null, swipe: () => null });
        }

        const width = mobilePanelWidth();
        const offset = $.model.swipe?.offset ?? 0;
        const travelVelocity =
          velocityOver(drag.samples, t) * (side === "left" ? 1 : -1);
        const nextOpen = swipeCommit(offset, travelVelocity, width);
        const wasOpen =
          side === "left" ? $.model.leftMobileOpen : $.model.rightMobileOpen;
        if (nextOpen !== wasOpen) {
          if (nextOpen) {
            drawerOpened();
          } else {
            drawerClosed();
          }
        }

        return $.evolve({
          drag: () => null,
          swipe: () => ({
            side,
            offset: nextOpen ? width : 0,
            progress: nextOpen ? width : 0,
            settling: true,
            settledAt: t,
            velocity: travelVelocity,
            settleMs: settleDurationMs(travelVelocity),
          }),
          leftMobileOpen: (open) => (side === "left" ? nextOpen : open),
          rightMobileOpen: (open) => (side === "right" ? nextOpen : open),
        });
      },
      CancelledSwipe: ({ pointerId }) =>
        $.model.drag === null || $.model.drag.pointerId === pointerId
          ? $.evolve({ drag: () => null, swipe: () => null })
          : $.model,
      PressedSwipeOnPanel: ({ side, pointerId, x, y, t }) => {
        if ($.model.drag !== null && $.model.drag.pointerId !== pointerId) {
          return $.model;
        }
        const open =
          side === "left" ? $.model.leftMobileOpen : $.model.rightMobileOpen;
        if (!open) {
          return $.model;
        }
        const width = mobilePanelWidth();
        return $.evolve({
          drag: () => ({
            pointerId,
            x,
            y,
            side,
            closing: true,
            moved: false,
            fromPanel: true,
            samples: [{ t, x }],
          }),
          swipe: () => ({
            side,
            offset: width,
            progress: width,
            settling: false,
            settledAt: 0,
            velocity: 0,
            settleMs: 0,
          }),
        });
      },
      SettledSwipe: ({ t }) => {
        const { swipe } = $.model;
        if (swipe?.settling !== true || t - swipe.settledAt < swipe.settleMs) {
          return $.model;
        }
        return $.evolve({ swipe: () => null });
      },
      PressedCategoryTrigger: ({ pointerId, y, t }) => {
        if ($.model.categoryDrag !== null) {
          return $.model;
        }
        const maxHeight = categoryFullHeight();
        const startHeight = categoryHeightOf($.model.categoryReveal, null);
        return $.evolve({
          suppressCategoryPointerId: () => null,
          categoryDrag: () => ({
            pointerId,
            startY: y,
            startHeight,
            height: startHeight,
            maxHeight,
            moved: false,
            samples: [{ t, y }],
          }),
        });
      },
      MovedCategoryTrigger: ({ pointerId, y, t }) => {
        const { categoryDrag } = $.model;
        if (categoryDrag === null || categoryDrag.pointerId !== pointerId) {
          return $.model;
        }
        const delta = y - categoryDrag.startY;
        return $.evolve({
          categoryDrag: () => ({
            ...categoryDrag,
            height: clamp(
              categoryDrag.startHeight + delta,
              0,
              categoryDrag.maxHeight
            ),
            moved: categoryDrag.moved || Math.abs(delta) > CATEGORY_DRAG_SLOP,
            samples: [...categoryDrag.samples, { t, y }].slice(-8),
          }),
        });
      },
      ReleasedCategoryTrigger: ({ pointerId, y, t }) => {
        const { categoryDrag } = $.model;
        if (categoryDrag === null || categoryDrag.pointerId !== pointerId) {
          return $.model;
        }
        if (!categoryDrag.moved) {
          return $.evolve({
            categoryDrag: () => null,
            suppressCategoryPointerId: pointerId,
            categoryReveal: (reveal) =>
              reveal === "closed" ? "half" : "closed",
          });
        }
        const velocity = velocityOver(
          categoryDrag.samples.map((sample) => ({
            t: sample.t,
            x: sample.y,
          })),
          t
        );
        const finalHeight = clamp(
          categoryDrag.startHeight + y - categoryDrag.startY,
          0,
          categoryDrag.maxHeight
        );
        const halfThreshold = categoryDrag.maxHeight / 4;
        const fullThreshold = (categoryDrag.maxHeight * 3) / 4;
        let nextReveal: CategoryReveal = "closed";
        if (finalHeight > fullThreshold) {
          nextReveal = "full";
        } else if (finalHeight > halfThreshold) {
          nextReveal = "half";
        }
        if (velocity > CATEGORY_FLING_VELOCITY && nextReveal !== "full") {
          nextReveal = nextReveal === "closed" ? "half" : "full";
        }
        if (velocity < -CATEGORY_FLING_VELOCITY && nextReveal !== "closed") {
          nextReveal = nextReveal === "full" ? "half" : "closed";
        }
        return $.evolve({
          categoryDrag: () => null,
          suppressCategoryPointerId: pointerId,
          categoryReveal: nextReveal,
        });
      },
      CancelledCategoryTrigger: ({ pointerId }) =>
        $.model.categoryDrag?.pointerId === pointerId
          ? $.evolve({
              categoryDrag: () => null,
              suppressCategoryPointerId: () => null,
            })
          : $.model,
      ToggledCategorySheet: ({ pointerId }) => {
        if ($.model.suppressCategoryPointerId === pointerId) {
          return $.evolve({ suppressCategoryPointerId: () => null });
        }
        return $.evolve({
          categoryDrag: () => null,
          suppressCategoryPointerId: () => null,
          categoryReveal: (reveal) => (reveal === "closed" ? "half" : "closed"),
        });
      },
      ClosedCategorySheet: () =>
        $.evolve({
          categoryReveal: "closed",
          categoryDrag: () => null,
        }),
      SelectedCategory: ({ id }) =>
        $.evolve({
          categoryReveal: "closed",
          categoryDrag: () => null,
          suppressCategoryPointerId: () => null,
        }).run(
          Router.patchSearch(
            AppRoute,
            AppRoute.CustomQuestions({ search: { category: id } }),
            { category: id }
          ).pipe(Command.asNoop)
        ),
    }),
  subscriptions: ({ model }) => [
    ...(model.drag === null
      ? []
      : [Subscription.make("swipe", swipePointerEvents())]),
    ...(model.categoryDrag === null
      ? []
      : [Subscription.make("categoryDrag", categoryDragPointerEvents())]),
    ...(model.swipe?.settling === true
      ? [Subscription.make("settle", settleEvents(model.swipe.settleMs))]
      : []),
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) => AppShellMessage.ChangedLanguage({ language }))
      )
    ),
    Subscription.make(
      "theme",
      Stream.fromEffect(ThemeService).pipe(
        Stream.flatMap((service) => service.theme),
        Stream.map((theme) => AppShellMessage.ChangedTheme({ theme }))
      )
    ),
    Subscription.make(
      "resolvedTheme",
      Stream.fromEffect(ThemeService).pipe(
        Stream.flatMap((service) => service.resolved),
        Stream.map((resolved) =>
          AppShellMessage.ChangedResolvedTheme({ resolved })
        )
      )
    ),
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, ctrl, meta, defaultPrevented }) => {
        if (defaultPrevented) {
          return;
        }
        if (key === "Escape" && model.categoryReveal !== "closed") {
          return AppShellMessage.ClosedCategorySheet();
        }
        if (key.toLowerCase() !== "b" || (!ctrl && !meta)) {
          return;
        }
        return AppShellMessage.ToggledSidebar();
      },
      { preventDefault: true }
    ),
  ],
  view: (h, model) => {
    const { language, resolved, leftCollapsed, rightCollapsed, swipe } = model;
    const { route } = h.props;
    const categories = categoriesOf(h.queries.categories);
    const question = questionOf(route);
    const categoryLabelText =
      question === undefined
        ? undefined
        : labelOf(categories, question.categoria, language);
    const categoryRoute = route._tag === "CustomQuestions";
    const selectedCategory = categoryRoute
      ? selectedCategoryOf(categories, route.search.category)
      : undefined;
    const selectedCategoryCount = categoryQuestionTotal(
      selectedCategory?.id,
      categoryCountsOf(h.queries.categoryCounts)
    );
    const categoryExpanded = categoryExpandedOf(
      route,
      model.categoryReveal,
      model.categoryDrag
    );
    const categoryHeight = categoryHeightOf(
      model.categoryReveal,
      model.categoryDrag
    );
    const mobileOpenLeft = model.leftMobileOpen;
    const mobileOpenRight = model.rightMobileOpen;
    const mobileOpen = mobileOpenLeft || mobileOpenRight;
    const glowEdge = glowEdgeOf(mobileOpenLeft, mobileOpenRight);
    const signedOffset = signedOffsetOf(swipe, mobileOpenLeft, mobileOpenRight);
    const motionStyle = drawerMotionStyle(signedOffset, swipe);
    const contentClass = question
      ? "min-w-0 flex-1 md:px-4 md:pt-4"
      : "min-w-0 flex-1 px-4 py-6";

    return h.div
      .class(
        "group/sidebar-wrapper relative flex min-h-svh w-full overflow-x-clip"
      )
      .style(motionStyle)
      .attr("data-drawer", drawerSideOf(mobileOpenLeft, mobileOpenRight))
      .children(
        AppSidebarLeft(h, {
          key: "left",
          props: {
            language,
            resolvedTheme: resolved,
            collapsed: leftCollapsed,
            mobileOpen: mobileOpenLeft || swipe?.side === "left",
            routeTag: h.props.route._tag,
          },
          onEmit: {
            RequestedLanguage: ({ language: next }) =>
              AppShellMessage.RequestedLanguageSidebarLeft({ language: next }),
            RequestedTheme: ({ theme }) =>
              AppShellMessage.RequestedThemeSidebarLeft({ theme }),
            DismissedNavigation: () =>
              AppShellMessage.DismissedNavigationSidebarLeft(),
            PressedPanel: ({ pointerId, x, y }) =>
              AppShellMessage.PressedSwipeOnPanel({
                side: "left",
                pointerId,
                x,
                y,
                t: Date.now(),
              }),
            RequestedToggleSidebar: () =>
              AppShellMessage.RequestedToggleSidebarLeft(),
          },
        }),
        h.main
          .class(
            cn(
              "drawer-content bg-background relative z-20 flex min-w-0 flex-1 flex-col max-md:touch-pan-y"
            )
          )
          .attr("data-slot", "sidebar-inset")
          .attr("data-glow-edge", glowEdge)
          .attrs(mobileOpen ? { inert: "" } : {})
          .on("pointerdown", ({ pointerId, x, y, pointerType }) =>
            blocksDrawerSwipe(elementAt(x, y))
              ? undefined
              : AppShellMessage.PressedSwipe({
                  pointerId,
                  x,
                  y,
                  pointerType,
                  t: Date.now(),
                })
          )
          .on("pointermove", ({ pointerId, x, y }) =>
            AppShellMessage.MovedSwipe({ pointerId, x, y, t: Date.now() })
          )
          .on("pointerup", ({ pointerId, x, y }) =>
            AppShellMessage.EndedSwipe({ pointerId, x, y, t: Date.now() })
          )
          .on("pointercancel", ({ pointerId }) =>
            AppShellMessage.CancelledSwipe({ pointerId })
          )
          .style({
            paddingInline:
              "env(safe-area-inset-left) env(safe-area-inset-right)",
            boxShadow: overlayShadow(glowEdge),
          })
          .children(
            ShellHeader(h, {
              language,
              title: headerTitle(language, route, categoryLabelText),
              hasProgress: question !== undefined,
              categoryTrigger: categoryRoute
                ? {
                    open: categoryExpanded,
                    label:
                      selectedCategory === undefined
                        ? translate(language, "categories.title")
                        : labelFor(selectedCategory, language),
                    count: translate(language, "custom.categoryPeekCount", {
                      count: selectedCategoryCount,
                    }),
                  }
                : undefined,
            }),
            h.div.class(contentClass).children(h.slots.content),
            mobileOpen
              ? h.div.class("hidden").onMount(LockPageScroll({}))
              : undefined
          ),
        categoryRoute
          ? CategorySheet(h, {
              key: "category-sheet",
              props: {
                open: categoryExpanded,
                dragging: model.categoryDrag !== null,
                height: categoryHeight,
                selected: selectedCategory?.id,
              },
              onEmit: {
                RequestedClose: () => AppShellMessage.ClosedCategorySheet(),
                Selected: ({ id }) => AppShellMessage.SelectedCategory({ id }),
                PressedHandle: ({ pointerId, y, t }) =>
                  AppShellMessage.PressedCategoryTrigger({
                    pointerId,
                    y,
                    t,
                  }),
                MovedHandle: ({ pointerId, y, t }) =>
                  AppShellMessage.MovedCategoryTrigger({
                    pointerId,
                    y,
                    t,
                  }),
                ReleasedHandle: ({ pointerId, y, t }) =>
                  AppShellMessage.ReleasedCategoryTrigger({
                    pointerId,
                    y,
                    t,
                  }),
                CancelledHandle: ({ pointerId }) =>
                  AppShellMessage.CancelledCategoryTrigger({ pointerId }),
                ToggledHandle: ({ pointerId }) =>
                  AppShellMessage.ToggledCategorySheet({ pointerId }),
              },
            })
          : undefined,
        categoryExpanded
          ? h.div.class("hidden").onMount(LockPageScroll({}))
          : undefined,
        drawerOverlayOf(h, swipe, mobileOpenLeft, mobileOpenRight),
        question === undefined
          ? undefined
          : AppSidebarRight(h, {
              key: "right",
              props: {
                language,
                categoria: question.categoria,
                nr: question.nr,
                collapsed: rightCollapsed,
                mobileOpen: mobileOpenRight || swipe?.side === "right",
              },
              onEmit: {
                DismissedNavigation: () =>
                  AppShellMessage.DismissedNavigationSidebarRight(),
                PressedPanel: ({ pointerId, x, y }) =>
                  AppShellMessage.PressedSwipeOnPanel({
                    side: "right",
                    pointerId,
                    x,
                    y,
                    t: Date.now(),
                  }),
              },
            })
      );
  },
});

export const AppShell = Component.provide(AppShellBase, [
  ChangeLanguage.layer,
  ChangeTheme.layer,
]);
