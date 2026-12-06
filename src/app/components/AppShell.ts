import { Component, Command, Router, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Menu, PanelRight } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Queue, Schema, Stream } from "effect";

import { LastCategory, lastCategoryOf } from "@/app/queries/LastCategory.ts";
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
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { AppSidebarLeft } from "./AppSidebarLeft.ts";
import { AppSidebarPanel } from "./AppSidebarPanel.ts";
import { AppSidebarRail } from "./AppSidebarRail.ts";
import { AppSidebarRight } from "./AppSidebarRight.ts";
import { ChangeRailPin } from "./ChangeRailPin.ts";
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
  LeftSidebarPointer: {},
  ToggledSidebar: {},
  ToggledRightRail: {},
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
  SelectedCategory: { id: Schema.String },
  SelectedSection: { section: Schema.Literals(RAIL_SECTIONS) },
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

const routeOfSection = (section: RailSection): AppRoute => {
  if (section === "sets") {
    return AppRoute.Sets();
  }
  return section === "questions"
    ? AppRoute.CustomQuestions({ search: {} })
    : AppRoute.Home();
};

const categoryOfRoute = (route: AppRoute): string | undefined =>
  questionOf(route)?.categoria ??
  (route._tag === "CustomQuestions" ? route.search.category : undefined);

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

const ProgressTrigger = (h: Html.H<ShellMessage>, language: Language) =>
  Button(h, {
    variant: "ghost",
    size: "icon-sm",
    class: "fixed top-2 right-2 z-20",
    onPress: AppShellMessage.ToggledRightRail(),
  })
    .attr("aria-label", translate(language, "nav.toggleProgress"))
    .attr("title", translate(language, "nav.toggleProgress"))
    .children(Icon(h, { icon: PanelRight }));

const MenuTrigger = (h: Html.H<ShellMessage>, language: Language) =>
  Button(h, {
    variant: "outline",
    size: "icon-sm",
    class:
      "bg-background/80 fixed top-2 left-2 z-20 backdrop-blur-sm md:hidden",
    onPress: AppShellMessage.RequestedToggleSidebarLeft(),
  })
    .attr("aria-label", translate(language, "nav.openMenu"))
    .attr("title", translate(language, "nav.openMenu"))
    .children(Icon(h, { icon: Menu }));

const MobileOverlay = (
  h: Html.H<ShellMessage>,
  leftOpen: boolean,
  progress: number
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
  const overlay =
    progress > 0 || swipe !== null
      ? MobileOverlay(h, mobileOpenLeft || swipe?.side === "left", progress)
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
    readonly activeSet?: string | undefined;
  }
) => {
  const { language } = options;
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
              activeCategory: categoryOfRoute(options.route),
              activeSet: options.activeSet,
            },
            onEmit: {
              SelectedCategory: ({ id }) =>
                AppShellMessage.SelectedCategory({ id }),
              RequestedTogglePin: () => AppShellMessage.RequestedTogglePin(),
              HoveredPanel: noSidebarMessage,
              LeftPanel: noSidebarMessage,
              PressedPanel: noSidebarMessage,
              DismissedNavigation: noSidebarMessage,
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
  }),
  message: AppShellMessage,
  slots: ["content"],
  queries: {
    lastCategory: {
      query: LastCategory,
      args: () => ({}),
    },
  },
  restore: (model) => ({
    ...model,
    drag: null,
    swipe: null,
    leftMobileOpen: false,
    rightMobileOpen: false,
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
          railPreview: true,
        }),
      RequestedTogglePin: () => {
        const pinned = !$.model.railPinned;
        return $.evolve({
          railPinned: pinned,
          railPreview: false,
          railHoverSection: null,
          railSection: $.model.railHoverSection ?? $.model.railSection,
        }).run(ChangeRailPin.make({ pinned }));
      },
      ClosedRailPreview: () =>
        $.evolve({ railPreview: false, railHoverSection: null }),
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
          const pinned = !$.model.railPinned;
          return $.evolve({
            railPinned: pinned,
            railPreview: false,
            railHoverSection: null,
            railSection: $.model.railHoverSection ?? $.model.railSection,
          }).run(ChangeRailPin.make({ pinned }));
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
      SelectedCategory: ({ id }) =>
        $.run(
          Router.push(
            AppRoute,
            AppRoute.CustomQuestions({ search: { category: id } })
          ).pipe(Command.asNoop)
        ),
      SelectedSection: ({ section }) =>
        $.run(
          Router.push(AppRoute, routeOfSection(section)).pipe(Command.asNoop)
        ),
    }),
  subscriptions: ({ model }) => [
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
      ({ key, ctrl, meta, shift, defaultPrevented }) => {
        let message: ShellMessage | undefined;
        if (!defaultPrevented) {
          if (key === "Escape" && model.railPreview) {
            message = AppShellMessage.ClosedRailPreview();
          } else if (key.toLowerCase() === "b" && (ctrl || meta) && shift) {
            message = AppShellMessage.ToggledSidebar();
          }
        }
        return message;
      },
      { preventDefault: true }
    ),
    HtmlSubscription.onDocument(
      "pointerup",
      ({ pointerId, x, y, pointerType }) =>
        pointerType === "touch"
          ? AppShellMessage.EndedSwipe({ pointerId, x, y, t: Date.now() })
          : undefined
    ),
    HtmlSubscription.onDocument("pointercancel", ({ pointerId, pointerType }) =>
      pointerType === "touch"
        ? AppShellMessage.CancelledSwipe({ pointerId })
        : undefined
    ),
  ],
  view: (h, model) => {
    const { language, resolved, leftCollapsed, rightCollapsed, swipe } = model;
    const { route } = h.props;
    const question = questionOf(route);
    const activeCategory = categoryOfRoute(route);
    const activeSet = activeCategory ?? lastCategoryOf(h.queries.lastCategory);
    const mobileOpenLeft = model.leftMobileOpen;
    const mobileOpenRight = model.rightMobileOpen;
    const mobileOpen = mobileOpenLeft || mobileOpenRight;
    const glowEdge = glowEdgeOf(mobileOpenLeft, mobileOpenRight);
    const signedOffset = signedOffsetOf(swipe, mobileOpenLeft, mobileOpenRight);
    const motionStyle = drawerMotionStyle(signedOffset, swipe);
    const drawerAtRest = swipe === null && !mobileOpen;
    const contentClass = question
      ? "relative min-w-0 flex-1 pt-12 md:px-4 md:pt-4"
      : "min-w-0 flex-1 px-4 pt-12 pb-6 md:pt-6";

    return h.div
      .class(
        "group/sidebar-wrapper relative flex min-h-svh w-full overflow-x-clip"
      )
      .style(motionStyle)
      .on("pointerdown", ({ x, y }) =>
        previewDismissal(model.railPreview, x, y)
      )
      .on("pointermove", ({ pointerId, x, y, pointerType }) =>
        pointerType === "touch"
          ? AppShellMessage.MovedSwipe({ pointerId, x, y, t: Date.now() })
          : undefined
      )
      .on("pointerup", ({ pointerId, x, y, pointerType }) =>
        pointerType === "touch"
          ? AppShellMessage.EndedSwipe({ pointerId, x, y, t: Date.now() })
          : undefined
      )
      .on("pointercancel", ({ pointerId, pointerType }) =>
        pointerType === "touch"
          ? AppShellMessage.CancelledSwipe({ pointerId })
          : undefined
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
          activeSet,
        }),
        AppSidebarLeft(h, {
          key: "left",
          props: {
            language,
            collapsed: leftCollapsed,
            mobileOpen: mobileOpenLeft || swipe?.side === "left",
            routeTag: h.props.route._tag,
            activeCategory,
            activeSet,
          },
          onEmit: {
            SelectedCategory: ({ id }) =>
              AppShellMessage.SelectedCategory({ id }),
            SelectedSection: ({ section }) =>
              AppShellMessage.SelectedSection({ section }),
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

          .style({
            paddingInline:
              "env(safe-area-inset-left) env(safe-area-inset-right)",
            boxShadow: overlayShadow(glowEdge),
          })
          .children(
            question === undefined ? undefined : ProgressTrigger(h, language),
            mobileOpen ? undefined : MenuTrigger(h, language),
            h.div.class(contentClass).children(h.slots.content),
            mobileOpen
              ? h.div.class("hidden").onMount(LockPageScroll({}))
              : undefined
          ),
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

export const AppShell = Component.provide(AppShellBase, [ChangeRailPin.layer]);
