import type { Subscription } from "@effect/ui";
import { describe, expect, it } from "vite-plus/test";

import {
  MOBILE_QUERY,
  isNarrow,
  mobileViewportSubscription,
  viewportMatches,
} from "./viewport.ts";

const defineMatchMedia = (matches: boolean): void => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
};

const defineInnerWidth = (width: number): void => {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });
};

describe(isNarrow, () => {
  it("treats a width just below the breakpoint as narrow", () => {
    expect(isNarrow(767)).toBeTruthy();
  });

  it("treats the breakpoint width itself as wide", () => {
    expect(isNarrow(768)).toBeFalsy();
  });
});

describe(viewportMatches, () => {
  it("uses a matching media query", () => {
    defineMatchMedia(true);
    expect(viewportMatches()).toBeTruthy();
  });

  it("uses a media query that does not match", () => {
    defineMatchMedia(false);
    expect(viewportMatches()).toBeFalsy();
  });

  it("falls back to the window width without matchMedia", () => {
    Reflect.deleteProperty(window, "matchMedia");
    defineInnerWidth(500);
    expect(viewportMatches()).toBeTruthy();
    defineInnerWidth(900);
    expect(viewportMatches()).toBeFalsy();
  });
});

describe(mobileViewportSubscription, () => {
  it("builds a subscription of the handler's message type", () => {
    const subscription: Subscription.Subscription<{
      changedViewport: boolean;
    }> = mobileViewportSubscription((mobile) => ({ changedViewport: mobile }));
    expect(subscription).toBeDefined();
    expect(subscription.key).toBe(
      `@effect/ui/html/mediaQuery:"${MOBILE_QUERY}"`
    );
  });
});
