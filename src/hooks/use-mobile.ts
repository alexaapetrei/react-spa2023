import { useSyncExternalStore } from "react";

const MOBILE_BREAKPOINT = 768;
const COMPACT_LANDSCAPE_QUERY =
  "(orientation: landscape) and (max-height: 500px)";
const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px), ${COMPACT_LANDSCAPE_QUERY}`;

const subscribeToMediaQuery = (listener: () => void): (() => void) => {
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener("change", listener);
  return () => mql.removeEventListener("change", listener);
};

const getIsMobile = (): boolean => window.matchMedia(MOBILE_QUERY).matches;

const getServerIsMobile = (): boolean => false;

export const useIsMobile = (): boolean =>
  useSyncExternalStore(subscribeToMediaQuery, getIsMobile, getServerIsMobile);
