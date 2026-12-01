import { Outlet, useRouterState } from "@tanstack/react-router";
import { PanelRightIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode, TransitionEvent } from "react";
import { useTranslation } from "react-i18next";

import { useIsMobile } from "@/hooks/use-mobile";
import { categoryLabel } from "@/lib/categories";

import { AppSidebarLeft } from "./app-sidebar-left";
import { AppSidebarRight } from "./app-sidebar-right";
import { Button } from "./ui/button";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "./ui/sidebar";
import { TooltipProvider } from "./ui/tooltip";

/** Routes opt in to the right rail by marking themselves in the route tree. */
interface ShellStaticData {
  questionContext?: boolean;
}

interface LeafParams {
  categoria?: string;
  nr?: string;
}
interface MobileSwipe {
  side: "left" | "right";
  progress: number;
  settling: boolean;
}

interface SwipeStart {
  pointerId: number;
  x: number;
  y: number;
  side: "left" | "right" | null;
  closing: boolean;
  moved: boolean;
}

const MOBILE_PANEL_REM = 18;
const SWIPE_THRESHOLD = 12;
const SETTLE_DELAY = 200;
const CONTENT_TRANSITION =
  "transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1), filter 200ms ease, box-shadow 200ms ease";
const DRAGGING_TRANSITION =
  "transform 0ms, filter 200ms ease, box-shadow 200ms ease";

const rootFontSizePixels = (): number => {
  const { fontSize } = getComputedStyle(document.documentElement);
  return Number(fontSize.replace("px", ""));
};

const mobilePanelWidth = (): number => rootFontSizePixels() * MOBILE_PANEL_REM;

const mobileSideOf = (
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

const swipeTravel = (
  dx: number,
  side: "left" | "right",
  closing: boolean
): number => {
  const base = side === "left" ? dx : -dx;
  return closing ? -base : base;
};

const settleProgress = (
  closing: boolean,
  crossedMidpoint: boolean,
  panelWidth: number
): number => (closing === crossedMidpoint ? 0 : panelWidth);

const contentTransform = (
  swipe: MobileSwipe | null,
  leftOpen: boolean,
  rightOpen: boolean
): string | undefined => {
  if (swipe) {
    return `translateX(${swipe.side === "left" ? "" : "-"}${swipe.progress}px)`;
  }
  if (leftOpen) {
    return `translateX(${MOBILE_PANEL_REM}rem)`;
  }
  if (rightOpen) {
    return `translateX(-${MOBILE_PANEL_REM}rem)`;
  }
  return undefined;
};

const contentTransition = (swipe: MobileSwipe | null): string =>
  swipe && !swipe.settling ? DRAGGING_TRANSITION : CONTENT_TRANSITION;

const beginSwipe = ({
  start,
  dx,
  activeSide,
  canSwipeRight,
  onOpen,
}: {
  start: SwipeStart;
  dx: number;
  activeSide: "left" | "right" | null;
  canSwipeRight: boolean;
  onOpen: (side: "left" | "right") => void;
}): void => {
  if (activeSide) {
    const closing =
      (activeSide === "left" && dx < 0) || (activeSide === "right" && dx > 0);
    if (!closing) {
      return;
    }
    start.side = activeSide;
    start.closing = true;
    return;
  }
  const side = dx > 0 ? "left" : "right";
  if (side === "right" && !canSwipeRight) {
    return;
  }
  start.side = side;
  onOpen(side);
};

/** Allows horizontal swipes across mobile app content to reveal its available rails. */
const SwipeableAppContent = ({
  children,
  className,
  enabled,
  canSwipeRight,
  activeSide,
  onOpen,
  onPreview,
  onCancel,
  onEndpointHaptic,
}: {
  children: ReactNode;
  className: string;
  enabled: boolean;
  canSwipeRight: boolean;
  activeSide: "left" | "right" | null;
  onOpen: (side: "left" | "right") => void;
  onPreview: (preview: MobileSwipe | null) => void;
  onCancel: (side: "left" | "right") => void;
  onEndpointHaptic: (endpoint: "open" | "closed") => void;
}) => {
  const { isMobile } = useSidebar();
  const swipeStart = useRef<SwipeStart | null>(null);
  const capturedPointer = useRef<number | null>(null);
  const settleTimer = useRef<number | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled || !isMobile || event.pointerType !== "touch") {
      return;
    }
    swipeStart.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      side: null,
      closing: false,
      moved: false,
    };
    capturedPointer.current = null;
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    if (!start || start.pointerId !== event.pointerId) {
      return;
    }

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) > SWIPE_THRESHOLD) {
      start.moved = true;
    }
    if (
      capturedPointer.current === null &&
      Math.abs(dx) > SWIPE_THRESHOLD &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      event.currentTarget.setPointerCapture(event.pointerId);
      capturedPointer.current = event.pointerId;
      beginSwipe({ start, dx, activeSide, canSwipeRight, onOpen });
    }
    const { side } = start;
    if (capturedPointer.current !== event.pointerId || !side) {
      return;
    }
    const panelWidth = mobilePanelWidth();
    const travel = swipeTravel(dx, side, start.closing);
    const progress = start.closing
      ? Math.max(0, Math.min(panelWidth - travel, panelWidth))
      : Math.max(0, Math.min(travel, panelWidth));
    onPreview({
      side,
      progress,
      settling: false,
    });
    if (!start.closing && progress >= panelWidth) {
      onEndpointHaptic("open");
    }
  };

  const finishSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    capturedPointer.current = null;
    if (!start || start.pointerId !== event.pointerId) {
      return;
    }
    if (
      Math.hypot(event.clientX - start.x, event.clientY - start.y) >
      SWIPE_THRESHOLD
    ) {
      start.moved = true;
    }

    const { side } = start;
    if (!side) {
      if (activeSide && !start.moved) {
        if (settleTimer.current !== null) {
          window.clearTimeout(settleTimer.current);
        }
        onPreview({ side: activeSide, progress: 0, settling: true });
        settleTimer.current = window.setTimeout(() => {
          onCancel(activeSide);
          onPreview(null);
          onEndpointHaptic("closed");
          settleTimer.current = null;
        }, SETTLE_DELAY);
      }
      return;
    }

    const dx = event.clientX - start.x;
    const travel = swipeTravel(dx, side, start.closing);
    const panelWidth = mobilePanelWidth();
    const crossedMidpoint = travel > panelWidth / 2;
    const alreadyFullyExtended = !start.closing && travel >= panelWidth;

    if (settleTimer.current !== null) {
      window.clearTimeout(settleTimer.current);
    }
    onPreview({
      side,
      progress: settleProgress(start.closing, crossedMidpoint, panelWidth),
      settling: !alreadyFullyExtended,
    });
    settleTimer.current = window.setTimeout(() => {
      if (crossedMidpoint && !start.closing) {
        onPreview({ side, progress: panelWidth, settling: false });
        onEndpointHaptic("open");
      } else if (crossedMidpoint) {
        onCancel(side);
        onPreview(null);
        onEndpointHaptic("closed");
      } else if (start.closing) {
        onPreview({
          side,
          progress: panelWidth,
          settling: false,
        });
      } else {
        onCancel(side);
        onPreview(null);
        onEndpointHaptic("closed");
      }
      settleTimer.current = null;
    }, SETTLE_DELAY);
  };

  const cancelSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    if (start?.pointerId === event.pointerId) {
      const { side } = start;
      if (side) {
        if (settleTimer.current !== null) {
          window.clearTimeout(settleTimer.current);
        }
        const panelWidth = mobilePanelWidth();
        onPreview({
          side,
          progress: start.closing ? panelWidth : 0,
          settling: true,
        });
        settleTimer.current = window.setTimeout(() => {
          if (start.closing) {
            onPreview({
              side,
              progress: panelWidth,
              settling: false,
            });
          } else {
            onCancel(side);
            settleTimer.current = window.setTimeout(() => onPreview(null), 50);
          }
        }, SETTLE_DELAY);
      }
      swipeStart.current = null;
    }
    if (capturedPointer.current === event.pointerId) {
      capturedPointer.current = null;
    }
  };

  return (
    <div
      className={className}
      style={{ touchAction: "pan-y" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishSwipe}
      onPointerCancel={cancelSwipe}
    >
      {children}
    </div>
  );
};

/**
 * The shell: left rail for navigation, content in the middle, right rail for
 * progress — the right one only existing while a question is on screen.
 *
 * The two rails get their own `SidebarProvider`s so collapsing one leaves the
 * other alone; the stock component keeps a single open/collapsed state per
 * provider. The right rail's provider is controlled from here so the header
 * button can reach it without being inside its tree.
 */
export const AppShell = () => {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [rightOpen, setRightOpen] = useState(true);
  const [leftMobileOpen, setLeftMobileOpen] = useState(false);
  const [rightMobileOpen, setRightMobileOpen] = useState(false);
  const [mobileSwipe, setMobileSwipe] = useState<MobileSwipe | null>(null);
  const lastHapticEndpoint = useRef<"open" | "closed">("closed");
  const vibrateAtEndpoint = (endpoint: "open" | "closed") => {
    if (lastHapticEndpoint.current === endpoint) {
      return;
    }
    lastHapticEndpoint.current = endpoint;
    if (typeof navigator !== "undefined") {
      navigator.vibrate?.(10);
    }
  };
  const mobileSidebarOpen = leftMobileOpen || rightMobileOpen;
  const mobileSidebarWidth = mobilePanelWidth();
  const mobileSidebarFullyExtended =
    mobileSidebarOpen &&
    (!mobileSwipe ||
      (!mobileSwipe.settling && mobileSwipe.progress >= mobileSidebarWidth));
  const mobileSidebarMoving =
    mobileSidebarOpen || (mobileSwipe?.progress ?? 0) > 0;

  useEffect(() => {
    if (!mobileSidebarOpen) {
      return;
    }

    const { scrollY } = window;
    const { position, top, left, right, width, overflow } = document.body.style;
    Object.assign(document.body.style, {
      position: "fixed",
      top: `-${scrollY}px`,
      left: "0",
      right: "0",
      width: "100%",
      overflow: "hidden",
    });

    return () => {
      Object.assign(document.body.style, {
        position,
        top,
        left,
        right,
        width,
        overflow,
      });
      window.scrollTo(0, scrollY);
    };
  }, [mobileSidebarOpen]);

  const handleLeftMobileChange = (open: boolean) => {
    setLeftMobileOpen(open);
    if (open) {
      setRightMobileOpen(false);
      return;
    }
    setMobileSwipe(null);
  };
  const handleRightMobileChange = (open: boolean) => {
    setRightMobileOpen(open);
    if (open) {
      setLeftMobileOpen(false);
      return;
    }
    setMobileSwipe(null);
  };

  const handleContentTransitionEnd = (
    event: TransitionEvent<HTMLDivElement>
  ) => {
    if (event.propertyName !== "transform") {
      return;
    }
    if (mobileSidebarOpen && !mobileSwipe) {
      vibrateAtEndpoint("open");
      return;
    }
    if (!mobileSidebarOpen) {
      vibrateAtEndpoint("closed");
    }
  };

  const handleToggleRight = () => {
    if (isMobile) {
      handleRightMobileChange(!rightMobileOpen);
      return;
    }
    setRightOpen((open) => !open);
  };

  const handleOpenSide = (side: "left" | "right") => {
    if (side === "left") {
      handleLeftMobileChange(true);
      return;
    }
    handleRightMobileChange(true);
  };

  const handleCancelSide = (side: "left" | "right") => {
    if (side === "left") {
      setLeftMobileOpen(false);
      return;
    }
    setRightMobileOpen(false);
  };

  const inQuestionContext = useRouterState({
    select: (state) =>
      state.matches.some(
        (match) =>
          (match.staticData as ShellStaticData | undefined)?.questionContext ===
          true
      ),
  });

  const headerTitle = useRouterState({
    select: (state) => {
      const { pathname } = state.location;
      const params = (state.matches.at(-1)?.params ?? {}) as LeafParams;

      if (pathname.startsWith("/retake/")) {
        return `${categoryLabel(params.categoria ?? "")} · ${t("nav.retake")}`;
      }
      if (pathname.startsWith("/categoria/")) {
        return `${categoryLabel(params.categoria ?? "")} · ${t("common.question")} ${Number(params.nr ?? 0) + 1}`;
      }
      if (pathname.startsWith("/intrebari")) {
        return t("nav.myQuestions");
      }
      if (pathname === "/sets") {
        return t("nav.sets");
      }
      return t("common.home");
    },
  });

  const glowEdge =
    mobileSwipe?.side ?? mobileSideOf(leftMobileOpen, rightMobileOpen);
  const activeMobileSide =
    mobileSideOf(leftMobileOpen, rightMobileOpen) ?? null;
  const contentClassName = inQuestionContext
    ? "min-w-0 flex-1 md:px-4 md:pt-4"
    : "min-w-0 flex-1 px-4 py-6";

  return (
    <TooltipProvider>
      <SidebarProvider
        openMobile={leftMobileOpen}
        onOpenMobileChange={handleLeftMobileChange}
        className="relative min-h-svh w-full overflow-x-clip"
      >
        <AppSidebarLeft />

        <SidebarInset
          data-glow-edge={glowEdge}
          onTransitionEnd={handleContentTransitionEnd}
          style={{
            paddingInline:
              "env(safe-area-inset-left) env(safe-area-inset-right)",
            filter: mobileSidebarFullyExtended ? "blur(2px)" : "none",
            boxShadow: mobileSidebarMoving
              ? "var(--sidebar-overlay-shadow, 0 0 2rem rgb(0 0 0 / 32%))"
              : "none",
            transform: contentTransform(
              mobileSwipe,
              leftMobileOpen,
              rightMobileOpen
            ),
            transition: contentTransition(mobileSwipe),
          }}
        >
          <header className="bg-background/95 sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b px-3 backdrop-blur">
            <SidebarTrigger className="-ml-1" />
            <h1 className="truncate text-sm font-medium">{headerTitle}</h1>

            {inQuestionContext && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="ml-auto"
                aria-label={t("nav.toggleProgress")}
                title={t("nav.toggleProgress")}
                onClick={handleToggleRight}
              >
                <PanelRightIcon />
              </Button>
            )}
          </header>

          <SwipeableAppContent
            className={contentClassName}
            enabled
            canSwipeRight={inQuestionContext}
            activeSide={activeMobileSide}
            onOpen={handleOpenSide}
            onPreview={setMobileSwipe}
            onEndpointHaptic={vibrateAtEndpoint}
            onCancel={handleCancelSide}
          >
            <Outlet />
          </SwipeableAppContent>
        </SidebarInset>

        {inQuestionContext && (
          <SidebarProvider
            open={rightOpen}
            onOpenChange={setRightOpen}
            openMobile={rightMobileOpen}
            onOpenMobileChange={handleRightMobileChange}
            className="min-h-0 w-0 shrink-0 md:w-auto"
          >
            <AppSidebarRight />
          </SidebarProvider>
        )}
      </SidebarProvider>
    </TooltipProvider>
  );
};
