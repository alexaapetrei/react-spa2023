import { assert, it } from "@effect/vitest";
import { Effect, Stream } from "effect";
import { afterEach, beforeEach, describe, vi } from "vite-plus/test";

import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  createTheme,
} from "@/app/services/theme";
import type { ResolvedTheme, Theme } from "@/app/services/theme";

interface MediaStub {
  readonly listeners: Set<() => void>;
  setDark: (dark: boolean) => void;
}

const originalMatchMedia = Object.getOwnPropertyDescriptor(
  window,
  "matchMedia"
);

const installMedia = (dark: boolean): MediaStub => {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_type: string, listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      listeners.delete(listener);
    },
  };
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => query,
    writable: true,
  });
  return {
    listeners,
    setDark: (next) => {
      query.matches = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
};

const restoreMedia = (): void => {
  if (originalMatchMedia === undefined) {
    Reflect.deleteProperty(window, "matchMedia");
    return;
  }
  Object.defineProperty(window, "matchMedia", originalMatchMedia);
};

const rootClasses = (): string[] => [...document.documentElement.classList];

const firstTheme = (theme: ReturnType<typeof createTheme>) =>
  theme.theme.pipe(Stream.take(1), Stream.runCollect);

describe("ThemeService", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.style.colorScheme = "";
  });

  afterEach(() => {
    restoreMedia();
    vi.restoreAllMocks();
  });

  it.effect("applies the stored theme before anyone subscribes", () =>
    Effect.gen(function* appliesStoredTheme() {
      localStorage.setItem(THEME_STORAGE_KEY, "dark");
      const theme = createTheme();

      assert.strictEqual(theme.current(), "dark");
      assert.strictEqual(theme.currentResolved(), "dark");
      assert.deepStrictEqual(rootClasses(), ["dark"]);
      assert.strictEqual(document.documentElement.style.colorScheme, "dark");
      assert.deepStrictEqual(yield* firstTheme(theme), ["dark"]);
    })
  );

  it.effect("defaults to system and follows the operating system", () =>
    Effect.gen(function* followsSystem() {
      const media = installMedia(true);
      const theme = createTheme();

      assert.strictEqual(theme.current(), DEFAULT_THEME);
      assert.deepStrictEqual(rootClasses(), ["dark"]);
      assert.strictEqual(localStorage.getItem(THEME_STORAGE_KEY), null);

      const seen: ResolvedTheme[] = [];
      yield* theme.resolved.pipe(
        Stream.tap((resolved) => {
          seen.push(resolved);
          return seen.length === 1
            ? Effect.sync(() => {
                media.setDark(false);
              })
            : Effect.void;
        }),
        Stream.take(2),
        Stream.runDrain
      );

      assert.deepStrictEqual(seen, ["dark", "light"]);
      assert.deepStrictEqual(rootClasses(), ["light"]);
      assert.strictEqual(document.documentElement.style.colorScheme, "light");
    })
  );

  it.effect("persists a chosen theme under the next-themes key", () =>
    Effect.gen(function* persistsChoice() {
      installMedia(true);
      const theme = createTheme();
      const seen: Theme[] = [];

      yield* theme.theme.pipe(
        Stream.tap((next) => {
          seen.push(next);
          return next === "system" ? theme.change("light") : Effect.void;
        }),
        Stream.take(2),
        Stream.runDrain
      );

      assert.deepStrictEqual(seen, ["system", "light"]);
      assert.strictEqual(localStorage.getItem(THEME_STORAGE_KEY), "light");
      assert.deepStrictEqual(rootClasses(), ["light"]);
      assert.strictEqual(theme.currentResolved(), "light");
    })
  );

  it.effect("reads a theme another tab wrote", () =>
    Effect.gen(function* readsOtherTab() {
      installMedia(false);
      const theme = createTheme();
      const seen: Theme[] = [];

      yield* theme.theme.pipe(
        Stream.tap((next) => {
          seen.push(next);
          if (seen.length > 1) {
            return Effect.void;
          }
          localStorage.setItem(THEME_STORAGE_KEY, "dark");
          window.dispatchEvent(
            new StorageEvent("storage", {
              key: THEME_STORAGE_KEY,
              newValue: "dark",
            })
          );
          return Effect.void;
        }),
        Stream.take(2),
        Stream.runDrain
      );

      assert.deepStrictEqual(seen, ["system", "dark"]);
      assert.deepStrictEqual(rootClasses(), ["dark"]);
    })
  );

  it.effect("stops listening when the last subscriber leaves", () =>
    Effect.gen(function* stopsListening() {
      installMedia(false);
      const theme = createTheme();
      const added = vi.spyOn(window, "addEventListener");
      const removed = vi.spyOn(window, "removeEventListener");

      yield* theme.theme.pipe(Stream.take(1), Stream.runCollect);

      assert.strictEqual(
        added.mock.calls.filter(([event]) => event === "storage").length,
        1
      );
      assert.strictEqual(
        removed.mock.calls.filter(([event]) => event === "storage").length,
        1
      );

      const seen = yield* theme.theme.pipe(Stream.take(1), Stream.runCollect);
      assert.deepStrictEqual(seen, ["system"]);
    })
  );
});
