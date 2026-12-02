import { Context, Effect, Layer, Queue, Stream } from "effect";
import type { Cause } from "effect";

export const THEME_STORAGE_KEY = "theme";

export const THEMES = ["system", "light", "dark"] as const;

export type Theme = (typeof THEMES)[number];

export const RESOLVED_THEMES = ["light", "dark"] as const;

export type ResolvedTheme = (typeof RESOLVED_THEMES)[number];

export const DEFAULT_THEME: Theme = "system";

const isTheme = (value: string | null): value is Theme =>
  value !== null && (THEMES as readonly string[]).includes(value);

const storage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

const readItem = (key: string): string | null =>
  storage()?.getItem(key) ?? null;

const writeItem = (key: string, value: string): void => {
  try {
    storage()?.setItem(key, value);
  } catch (error) {
    void error;
  }
};

const readTheme = (): Theme => {
  const stored = readItem(THEME_STORAGE_KEY);
  return isTheme(stored) ? stored : DEFAULT_THEME;
};

const darkQuery = (): MediaQueryList | undefined => {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return undefined;
  }
  return window.matchMedia("(prefers-color-scheme: dark)");
};

const resolveTheme = (
  theme: Theme,
  prefersDark: () => boolean
): ResolvedTheme => {
  if (theme === "system") {
    return prefersDark() ? "dark" : "light";
  }
  return theme;
};

const applyTheme = (theme: ResolvedTheme): void => {
  const root = document.documentElement;
  root.classList.remove(...RESOLVED_THEMES);
  root.classList.add(theme);
  root.style.colorScheme = theme;
};

export interface ThemeShape {
  readonly theme: Stream.Stream<Theme>;
  readonly resolved: Stream.Stream<ResolvedTheme>;
  readonly current: () => Theme;
  readonly currentResolved: () => ResolvedTheme;
  readonly change: (theme: Theme) => Effect.Effect<void>;
}

export const createTheme = (): ThemeShape => {
  const media = darkQuery();
  const prefersDark = (): boolean => media?.matches ?? false;

  let theme = readTheme();
  let resolved = resolveTheme(theme, prefersDark);
  applyTheme(resolved);

  const themeQueues = new Set<Queue.Queue<Theme, Cause.Done>>();
  const resolvedQueues = new Set<Queue.Queue<ResolvedTheme, Cause.Done>>();
  let listening = false;

  const apply = (nextTheme: Theme): void => {
    const themeChanged = nextTheme !== theme;
    const nextResolved = resolveTheme(nextTheme, prefersDark);
    const resolvedChanged = nextResolved !== resolved;
    theme = nextTheme;
    resolved = nextResolved;
    if (resolvedChanged) {
      applyTheme(resolved);
      for (const queue of resolvedQueues) {
        Queue.offerUnsafe(queue, resolved);
      }
    }
    if (themeChanged) {
      for (const queue of themeQueues) {
        Queue.offerUnsafe(queue, theme);
      }
    }
  };

  const sync = (): void => {
    apply(readTheme());
  };

  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      sync();
    }
  };

  const onMediaChange = (): void => {
    if (theme === "system") {
      sync();
    }
  };

  const startListening = (): void => {
    if (listening) {
      return;
    }
    listening = true;
    window.addEventListener("storage", onStorage);
    media?.addEventListener("change", onMediaChange);
  };

  const stopListening = (): void => {
    if (themeQueues.size > 0 || resolvedQueues.size > 0) {
      return;
    }
    listening = false;
    window.removeEventListener("storage", onStorage);
    media?.removeEventListener("change", onMediaChange);
  };

  const themeStream = Stream.callback<Theme>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        startListening();
        themeQueues.add(queue);
        Queue.offerUnsafe(queue, theme);
      }),
      () =>
        Effect.sync(() => {
          themeQueues.delete(queue);
          stopListening();
        })
    )
  );

  const resolvedStream = Stream.callback<ResolvedTheme>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        startListening();
        resolvedQueues.add(queue);
        Queue.offerUnsafe(queue, resolved);
      }),
      () =>
        Effect.sync(() => {
          resolvedQueues.delete(queue);
          stopListening();
        })
    )
  );

  return {
    theme: themeStream,
    resolved: resolvedStream,
    current: () => theme,
    currentResolved: () => resolved,
    change: (next) =>
      Effect.sync(() => {
        writeItem(THEME_STORAGE_KEY, next);
        apply(next);
      }),
  };
};

let sharedTheme: ThemeShape | undefined;

const appTheme = (): ThemeShape => {
  sharedTheme ??= createTheme();
  return sharedTheme;
};

export const currentTheme = (): Theme => appTheme().current();

export const currentResolvedTheme = (): ResolvedTheme =>
  appTheme().currentResolved();

export class ThemeService extends Context.Service<ThemeService, ThemeShape>()(
  "Theme"
) {
  static readonly layer = Layer.sync(ThemeService, appTheme);

  static layerFor(instance: ThemeShape): Layer.Layer<ThemeService> {
    return Layer.succeed(ThemeService, instance);
  }
}
