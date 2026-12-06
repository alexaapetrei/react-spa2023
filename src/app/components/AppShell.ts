import { Component, Command, Router, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "@effect/ui/html";
import { PanelLeft, PanelRight } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Queue, Schema, Stream } from "effect";

import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CategoryCountsQuery,
  categoryCountsOf,
} from "@/app/queries/CategoryCounts.ts";
import { AppRoute } from "@/app/routes.ts";
import { drawerClosed, drawerOpened } from "@/app/services/haptics.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import {
  RailPreference,
  currentRailPinned,
} from "@/app/services/rail-preference.ts";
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
import { AppSidebarPanel } from "./AppSidebarPanel.ts";
import { AppSidebarRail } from "./AppSidebarRail.ts";
import { AppSidebarRight } from "./AppSidebarRight.ts";
import { ChangeLanguage } from "./ChangeLanguage.ts";
import { ChangeRailPin } from "./ChangeRailPin.ts";
import { ChangeTheme } from "./ChangeTheme.ts";
import { selectedCategoryOf } from "./drawer/category.ts";
import { linearEasing, settleDurationMs } from "./drawer/ease.ts";
import { LockPageScroll } from "./drawer/scroll-lock.ts";
import { RAIL_SECTIONS } from "./sidebar/AppSidebarSections.ts";
import type { RailSection } from "./sidebar/AppSidebarSections.ts";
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
  ChangedPin: { pinned: Schema.Boolean },
  ChangedViewport: { wide: Schema.Boolean },
  HoveredRailSection: { section: Schema.Literals(RAIL_SECTIONS) },
  FocusedRailSection: { section: Schema.Literals(RAIL_SECTIONS) },
  SelectedRailSection: { section: Schema.Literals(RAIL_SECTIONS) },
  RequestedTogglePin: {},
  LeftSidebar: {},
  ClosedRailPreview: {},
  CompletedSidebarFocus: {},
  LeftSidebarPointer: {},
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
  ChangedCategoryReveal: {
    reveal: Schema.Literals(["closed", "half", "full"]),
  },
  ClosedCategorySheet: {},
  SelectedCategory: { id: Schema.String },
});

type ShellMessage = typeof AppShellMessage.Type;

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

const categoryPeekHeight = (): number =>
  Math.max(0, Math.round((globalThis.innerHeight || 800) * 0.67));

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
  return reveal === "half" ? categoryPeekHeight() : 0;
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

const WIDE_VIEWPORT_QUERY = "(min-width: 1200px)";

const isWideViewport = (): boolean => {
  if (typeof globalThis.matchMedia !== "function") {
    return false;
  }
  return globalThis.matchMedia(WIDE_VIEWPORT_QUERY).matches;
};

const viewportEvents = (): Stream.Stream<ShellMessage> =>
  Stream.callback<ShellMessage>((queue) =>
    Effect.gen(function* watchViewport() {
      if (typeof globalThis.matchMedia !== "function") {
        yield* Effect.never;
        return;
      }
      const media = globalThis.matchMedia(WIDE_VIEWPORT_QUERY);
      const emit = (): void => {
        Queue.offerUnsafe(
          queue,
          AppShellMessage.ChangedViewport({ wide: media.matches })
        );
      };
      media.addEventListener("change", emit);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          media.removeEventListener("change", emit);
        })
      );
      yield* Effect.never;
    })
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

const SidebarTrigger = Html.ref("SidebarTrigger", "button");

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
    .attr("data-slot", "shell-header")
    .children(
      h.div.class("flex min-w-0 flex-1 items-center gap-2").children(
        Button(h, {
          variant: "ghost",
          size: "icon-sm",
          class: "-ml-1",
          onPress: AppShellMessage.ToggledSidebar(),
        })
          .ref(SidebarTrigger)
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
  dragActive: boolean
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
    })
    .attr("data-slot", "sidebar-overlay")
    .on("pointerdown", ({ pointerId, x, y, pointerType }) =>
      pointerType === "touch"
        ? AppShellMessage.PressedSwipe({
            pointerId,
            x,
            y,
            pointerType,
            t: Date.now(),
          })
        : undefined
    )
    .on("pointermove", ({ pointerId, x, y }) =>
      dragActive
        ? AppShellMessage.MovedSwipe({ pointerId, x, y, t: Date.now() })
        : undefined
    )
    .on("pointerup", ({ pointerId, x, y }) =>
      dragActive
        ? AppShellMessage.EndedSwipe({ pointerId, x, y, t: Date.now() })
        : undefined
    )
    .on("pointercancel", ({ pointerId }) =>
      dragActive ? AppShellMessage.CancelledSwipe({ pointerId }) : undefined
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
  mobileOpenRight: boolean,
  dragActive: boolean
) => {
  const progress = drawerProgressOf(swipe, mobileOpenLeft || mobileOpenRight);
  const overlay =
    progress > 0 || swipe !== null
      ? MobileOverlay(
          h,
          mobileOpenLeft || swipe?.side === "left",
          progress,
          dragActive
        )
      : undefined;
  return overlay;
};

const elementAt = (x: number, y: number): Element | null =>
  typeof document.elementFromPoint === "function"
    ? document.elementFromPoint(x, y)
    : null;

const sectionForRoute = (route: AppRoute): RailSection => {
  if (
    route._tag === "Sets" ||
    route._tag === "Categoria" ||
    route._tag === "Retake"
  ) {
    return "sets";
  }
  return route._tag === "CustomQuestions" ? "questions" : "home";
};

const sidebarHasFocus = (): boolean =>
  typeof document !== "undefined" &&
  Boolean(document.activeElement?.closest('[data-slot="desktop-sidebar"]'));

const noSidebarMessage = (): undefined => undefined;

const previewDismissal = (
  preview: boolean,
  x: number,
  y: number
): ShellMessage | undefined =>
  preview &&
  !elementAt(x, y)?.closest(
    '[data-slot="desktop-sidebar"], [data-sidebar="trigger"]'
  )
    ? AppShellMessage.LeftSidebar()
    : undefined;

const DesktopSidebar = (
  h: Html.H<ShellMessage>,
  options: {
    readonly language: Language;
    readonly resolved: "light" | "dark";
    readonly route: AppRoute;
    readonly pinned: boolean;
    readonly preview: boolean;
    readonly hoverSection: RailSection | null;
    readonly selectedSection: RailSection | null;
    readonly wide: boolean;
  }
) => {
  const { language, resolved } = options;
  const activeSection = sectionForRoute(options.route);
  const panelSection =
    options.hoverSection ?? options.selectedSection ?? activeSection;
  const panelPinned = options.pinned && options.wide;
  const panelVisible = panelPinned || options.preview;
  return h.div
    .class("sticky top-0 z-30 hidden h-svh shrink-0 self-start md:flex")
    .attr("data-slot", "desktop-sidebar")
    .on("pointerleave", AppShellMessage.LeftSidebarPointer())
    .on("focusout", ({ within }) =>
      within ? undefined : AppShellMessage.LeftSidebar()
    )
    .children(
      AppSidebarRail(h, {
        key: "rail",
        props: {
          language,
          resolvedTheme: resolved,
          section: activeSection,
          previewing: panelVisible,
          previewSection: panelSection,
        },
        onEmit: {
          HoveredSection: ({ section }) =>
            AppShellMessage.HoveredRailSection({ section }),
          FocusedSection: ({ section }) =>
            AppShellMessage.FocusedRailSection({ section }),
          SelectedSection: ({ section }) =>
            AppShellMessage.SelectedRailSection({ section }),
          RequestedLanguage: ({ language: next }) =>
            AppShellMessage.RequestedLanguageSidebarLeft({
              language: next,
            }),
          RequestedTheme: ({ theme }) =>
            AppShellMessage.RequestedThemeSidebarLeft({ theme }),
          DismissedNavigation: () => AppShellMessage.LeftSidebar(),
        },
      }),
      panelVisible
        ? AppSidebarPanel(h, {
            key: "panel",
            props: {
              language,
              section: panelSection,
              mode: panelPinned ? "pinned" : "preview",
              canPin: options.wide,
              activeCategory:
                options.route._tag === "CustomQuestions"
                  ? options.route.search.category
                  : undefined,
            },
            onEmit: {
              RequestedTogglePin: () => AppShellMessage.RequestedTogglePin(),
              HoveredPanel: noSidebarMessage,
              LeftPanel: noSidebarMessage,
              PressedPanel: noSidebarMessage,
            },
          })
        : undefined
    );
};

const AppShellBase = Html.component({
  name: "AppShell",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    theme: Schema.Literals(THEMES),
    resolved: Schema.Literals(RESOLVED_THEMES),
    leftCollapsed: Schema.Boolean,
    rightCollapsed: Schema.Boolean,
    railPinned: Schema.Boolean,
    railPreview: Schema.Boolean,
    railHoverSection: Schema.NullOr(Schema.Literals(RAIL_SECTIONS)),
    railSection: Schema.NullOr(Schema.Literals(RAIL_SECTIONS)),
    railWide: Schema.Boolean,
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
    railPreview: false,
    railHoverSection: null,
  }),
}).make({
  init: () => ({
    language: currentLanguage(),
    theme: currentTheme(),
    resolved: currentResolvedTheme(),
    leftCollapsed: false,
    rightCollapsed: false,
    railPinned: currentRailPinned(),
    railPreview: false,
    railHoverSection: null,
    railSection: null,
    railWide: isWideViewport(),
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
      ChangedPin: ({ pinned }) => $.evolve({ railPinned: pinned }),
      ChangedViewport: ({ wide }) =>
        $.evolve({
          railWide: wide,
          railPreview: $.model.railPinned && !wide,
          railHoverSection: null,
        }),
      HoveredRailSection: ({ section }) =>
        $.evolve({ railHoverSection: section, railPreview: true }),
      FocusedRailSection: ({ section }) =>
        $.evolve({ railHoverSection: section, railPreview: true }),
      SelectedRailSection: ({ section }) =>
        $.evolve({
          railSection: section,
          railHoverSection: null,
          railPreview: !$.model.railWide,
          railPinned: true,
        }).run(ChangeRailPin.make({ pinned: true })),
      RequestedTogglePin: () =>
        $.evolve({
          railPinned: (pinned) => !pinned,
          railPreview: true,
          railSection: $.model.railHoverSection ?? $.model.railSection,
        }).run(ChangeRailPin.make({ pinned: !$.model.railPinned })),
      CompletedSidebarFocus: () => $.model,
      ClosedRailPreview: () =>
        $.evolve({ railPreview: false, railHoverSection: null }).run(
          HtmlCommand.focus(
            SidebarTrigger,
            () => AppShellMessage.CompletedSidebarFocus(),
            { preventScroll: true }
          )
        ),
      LeftSidebar: () =>
        $.evolve({ railPreview: false, railHoverSection: null }),
      LeftSidebarPointer: () =>
        sidebarHasFocus()
          ? $.model
          : $.evolve({ railPreview: false, railHoverSection: null }),
      ToggledSidebar: () => {
        if (isMobileViewport()) {
          if ($.model.leftMobileOpen) {
            drawerClosed();
          } else {
            drawerOpened();
          }
          return $.evolve({
            leftMobileOpen: (open) => !open,
            rightMobileOpen: false,
          });
        }
        if ($.model.railWide) {
          return $.evolve({
            railPinned: (pinned) => !pinned,
            railPreview: false,
            railHoverSection: null,
          }).run(ChangeRailPin.make({ pinned: !$.model.railPinned }));
        }
        return $.evolve({
          railPreview: (preview) => !preview,
          railHoverSection: null,
        });
      },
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
        const delta = categoryDrag.startY - y;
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
        const velocity = -velocityOver(
          categoryDrag.samples.map((sample) => ({
            t: sample.t,
            x: sample.y,
          })),
          t
        );
        const finalHeight = clamp(
          categoryDrag.startHeight + categoryDrag.startY - y,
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
      ChangedCategoryReveal: ({ reveal }) =>
        $.evolve({
          categoryReveal: reveal,
          categoryDrag: () => null,
        }),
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
    Subscription.make("viewport", viewportEvents()),
    Subscription.make(
      "railPin",
      Stream.fromEffect(RailPreference).pipe(
        Stream.flatMap((service) => service.pinned),
        Stream.map((pinned) => AppShellMessage.ChangedPin({ pinned }))
      )
    ),
    HtmlSubscription.onMediaQuery<ShellMessage>("(width < 48rem)", (mobile) =>
      mobile ? AppShellMessage.LeftSidebar() : undefined
    ),
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, ctrl, meta, defaultPrevented }) => {
        let message: ShellMessage | undefined;
        if (!defaultPrevented) {
          if (key === "Escape" && model.categoryReveal !== "closed") {
            message = AppShellMessage.ClosedCategorySheet();
          } else if (key === "Escape" && model.railPreview) {
            message = AppShellMessage.ClosedRailPreview();
          } else if (key.toLowerCase() === "b" && (ctrl || meta)) {
            message = AppShellMessage.ToggledSidebar();
          }
        }
        return message;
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
    const drawerAtRest = swipe === null && !mobileOpen;
    const contentClass = question
      ? "min-w-0 flex-1 md:px-4 md:pt-4"
      : "min-w-0 flex-1 px-4 py-6";

    return h.div
      .class(
        "group/sidebar-wrapper relative flex min-h-svh w-full overflow-x-clip"
      )
      .style(motionStyle)
      .on("pointerdown", ({ x, y }) =>
        previewDismissal(model.railPreview, x, y)
      )
      .attr("data-drawer", drawerSideOf(mobileOpenLeft, mobileOpenRight))
      .children(
        DesktopSidebar(h, {
          language,
          resolved,
          route,
          pinned: model.railPinned,
          preview: model.railPreview,
          hoverSection: model.railHoverSection,
          selectedSection: model.railSection,
          wide: model.railWide,
        }),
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
          .attr("data-drawer-at-rest", drawerAtRest ? "" : undefined)
          .attr("data-glow-edge", glowEdge)
          .attrs(mobileOpen ? { inert: "" } : {})
          .on("pointerdown", ({ pointerId, x, y, pointerType }) =>
            pointerType === "touch" && !blocksDrawerSwipe(elementAt(x, y))
              ? AppShellMessage.PressedSwipe({
                  pointerId,
                  x,
                  y,
                  pointerType,
                  t: Date.now(),
                })
              : undefined
          )
          .on("pointermove", ({ pointerId, x, y }) =>
            model.drag === null
              ? undefined
              : AppShellMessage.MovedSwipe({ pointerId, x, y, t: Date.now() })
          )
          .on("pointerup", ({ pointerId, x, y }) =>
            model.drag === null
              ? undefined
              : AppShellMessage.EndedSwipe({ pointerId, x, y, t: Date.now() })
          )
          .on("pointercancel", ({ pointerId }) =>
            model.drag === null
              ? undefined
              : AppShellMessage.CancelledSwipe({ pointerId })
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
                height: categoryFullHeight(),
                offset: Math.max(0, categoryFullHeight() - categoryHeight),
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
                RequestedReveal: ({ reveal }) =>
                  AppShellMessage.ChangedCategoryReveal({ reveal }),
              },
            })
          : undefined,
        categoryExpanded
          ? h.div.class("hidden").onMount(LockPageScroll({}))
          : undefined,
        drawerOverlayOf(
          h,
          swipe,
          mobileOpenLeft,
          mobileOpenRight,
          model.drag !== null
        ),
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
  ChangeRailPin.layer,
  ChangeTheme.layer,
]);
