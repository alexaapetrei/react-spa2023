export const MOBILE_PANEL_REM = 18;

export const SWIPE_THRESHOLD = 12;

export const FLICK_VELOCITY = 0.4;

export const PARALLAX = 0.3;

export const MOBILE_BREAKPOINT_QUERY = "(max-width: 767px)";

const SWIPE_BLOCKERS = [
  "a[href]",
  "button",
  "input",
  "label",
  "select",
  "textarea",
  "[contenteditable='true']",
  "[data-dialog-portal]",
  "[role='alertdialog']",
  "[role='button']",
  "[role='dialog']",
  "[role='link']",
  "[role='slider']",
].join(", ");

export const blocksDrawerSwipe = (element: Element | null): boolean =>
  element !== null && element.closest(SWIPE_BLOCKERS) !== null;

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

export const RUBBER = 0.25;

export const PROJECT_MS = 150;

export const swipeCommit = (
  offset: number,
  velocity: number,
  panelWidth: number
): boolean => offset + velocity * PROJECT_MS > panelWidth / 2;

export const VELOCITY_WINDOW_MS = 100;

export const REST_MS = 50;

export interface VelocitySample {
  readonly t: number;
  readonly x: number;
}

export const rubberBand = (raw: number, width: number): number => {
  if (raw < 0) {
    return raw * RUBBER;
  }
  if (raw > width) {
    return width + (raw - width) * RUBBER;
  }
  return raw;
};

export const velocityOver = (
  samples: readonly VelocitySample[],
  now: number
): number => {
  const recent = samples.filter(
    (sample) => now - sample.t <= VELOCITY_WINDOW_MS
  );
  const [first] = recent;
  const last = recent.at(-1);
  if (first === undefined || last === undefined || first === last) {
    return 0;
  }
  if (now - last.t > REST_MS) {
    return 0;
  }
  const span = last.t - first.t;
  if (span < 16) {
    return 0;
  }
  return (last.x - first.x) / span;
};
