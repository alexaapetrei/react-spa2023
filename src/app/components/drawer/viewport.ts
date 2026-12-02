import { HtmlSubscription } from "@effect/ui/html";

export const MOBILE_QUERY = "(max-width: 767px)";

export const isNarrow = (width: number): boolean => width < 768;

export const viewportMatches = (): boolean => {
  if (typeof window === "undefined") {
    return false;
  }
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(MOBILE_QUERY).matches;
  }
  return isNarrow(window.innerWidth);
};

export const mobileViewportSubscription = <Msg>(
  handler: (mobile: boolean) => Msg
) => HtmlSubscription.onMediaQuery(MOBILE_QUERY, handler);
