export const MOBILE_PANEL_REM = 18;

export const SWIPE_THRESHOLD = 12;

export const FLICK_VELOCITY = 0.4;

export const PARALLAX = 0.3;

export const MOBILE_BREAKPOINT_QUERY = "(max-width: 767px)";

export type SwipeSide = "left" | "right";

export const swipeSideOf = (dx: number, dy: number): SwipeSide | undefined => {
  if (Math.abs(dx) <= SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy)) {
    return undefined;
  }
  return dx > 0 ? "left" : "right";
};

export const isClosingSwipe = (side: SwipeSide, dx: number): boolean =>
  side === "left" ? dx < 0 : dx > 0;

export const swipeTravel = (
  dx: number,
  side: SwipeSide,
  closing: boolean
): number => {
  const base = side === "left" ? dx : -dx;
  return closing ? -base : base;
};

export const swipeProgress = (
  travel: number,
  closing: boolean,
  panelWidth: number
): number =>
  closing
    ? Math.max(0, Math.min(panelWidth - travel, panelWidth))
    : Math.max(0, Math.min(travel, panelWidth));

export const swipeCommits = (travel: number, panelWidth: number): boolean =>
  travel > panelWidth / 2;

export const isMobileViewport = (): boolean => {
  if (typeof window === "undefined") {
    return false;
  }
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(MOBILE_BREAKPOINT_QUERY).matches;
  }
  return window.innerWidth < 768;
};

export const mobilePanelWidth = (): number => {
  const fallback = MOBILE_PANEL_REM * 16;
  if (typeof document === "undefined") {
    return fallback;
  }
  const size = Number(
    getComputedStyle(document.documentElement).fontSize.replace("px", "")
  );
  return (Number.isFinite(size) && size > 0 ? size : 16) * MOBILE_PANEL_REM;
};

export const openSideOf = (
  leftOpen: boolean,
  rightOpen: boolean
): SwipeSide | undefined => {
  if (leftOpen) {
    return "left";
  }
  return rightOpen ? "right" : undefined;
};
