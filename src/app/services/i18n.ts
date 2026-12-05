import { Context, Effect, Layer, Queue, Stream } from "effect";
import type { Cause } from "effect";
import { createInstance } from "i18next";
import type { i18n as I18nInstance, ResourceKey, TOptions } from "i18next";

import { isLanguage } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";
import de from "@/locales/de/tr.json";
import en from "@/locales/en/tr.json";
import hu from "@/locales/hu/tr.json";
import ro from "@/locales/ro/tr.json";

export const LANGUAGE_STORAGE_KEY = "i18nLanguage";

export const FALLBACK_LANGUAGE: Language = "ro";

export const languageLabels = {
  de: "Deutsch",
  en: "English",
  hu: "Magyar",
  ro: "Română",
} satisfies Record<Language, string>;

const resources = {
  de: { translation: de },
  en: { translation: en },
  hu: { translation: hu },
  ro: { translation: ro },
} satisfies Record<Language, { translation: ResourceKey }>;

export interface I18nShape {
  readonly language: Stream.Stream<Language>;
  readonly current: () => Language;
  readonly change: (language: Language) => Effect.Effect<void>;
  readonly translate: (
    language: Language,
    key: string,
    options?: TOptions
  ) => string;
}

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
  } catch {
    /* ignore */
  }
};

const persistedLanguage = (): Language => {
  const stored = readItem(LANGUAGE_STORAGE_KEY);
  return isLanguage(stored) ? stored : FALLBACK_LANGUAGE;
};

const languageOf = (instance: I18nInstance): Language =>
  isLanguage(instance.language) ? instance.language : FALLBACK_LANGUAGE;

const createLanguages = (instance: I18nInstance) => {
  let latest = languageOf(instance);
  const queues = new Set<Queue.Queue<Language, Cause.Done>>();

  const publish = (): void => {
    const next = languageOf(instance);
    if (next === latest) {
      return;
    }
    latest = next;
    for (const queue of queues) {
      Queue.offerUnsafe(queue, next);
    }
  };

  const stream = Stream.callback<Language>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        queues.add(queue);
        Queue.offerUnsafe(queue, latest);
      }),
      () =>
        Effect.sync(() => {
          queues.delete(queue);
        })
    )
  );

  return { stream, publish };
};

export const createI18n = (): I18nShape => {
  const instance = createInstance();

  void instance.init({
    resources,
    lng: persistedLanguage(),
    fallbackLng: FALLBACK_LANGUAGE,
    initAsync: false,
    interpolation: { escapeValue: false },
  });

  const languages = createLanguages(instance);

  instance.on("languageChanged", (language) => {
    if (isLanguage(language)) {
      writeItem(LANGUAGE_STORAGE_KEY, language);
    }
    languages.publish();
  });

  const translate = (
    language: Language,
    key: string,
    options?: TOptions
  ): string => instance.t(key, { ...options, lng: language });

  return {
    language: languages.stream,
    current: () => languageOf(instance),
    change: (language) =>
      Effect.promise(async () => await instance.changeLanguage(language)).pipe(
        Effect.asVoid
      ),
    translate,
  };
};

let sharedI18n: I18nShape | undefined;

const appI18n = (): I18nShape => {
  sharedI18n ??= createI18n();
  return sharedI18n;
};

export const currentLanguage = (): Language => appI18n().current();

export const translate = (
  language: Language,
  key: string,
  options?: TOptions
): string => appI18n().translate(language, key, options);

export class I18n extends Context.Service<I18n, I18nShape>()("I18n") {
  static readonly layer = Layer.sync(I18n, appI18n);

  static layerFor(instance: I18nShape): Layer.Layer<I18n> {
    return Layer.succeed(I18n, instance);
  }
}
