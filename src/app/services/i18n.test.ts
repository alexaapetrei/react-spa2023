import { assert, it } from "@effect/vitest";
import { Effect, Stream } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import {
  FALLBACK_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  createI18n,
  translate,
} from "@/app/services/i18n";
import type { Language } from "@/lib/db/types";
import de from "@/locales/de/tr.json";
import en from "@/locales/en/tr.json";
import ro from "@/locales/ro/tr.json";

const firstLanguage = (i18n: ReturnType<typeof createI18n>) =>
  i18n.language.pipe(Stream.take(1), Stream.runCollect);

describe("I18n", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("reads the language the React app persisted", () =>
    Effect.gen(function* readsPersistedLanguage() {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, "de");
      const i18n = createI18n();

      assert.strictEqual(i18n.current(), "de");
      assert.deepStrictEqual(yield* firstLanguage(i18n), ["de"]);
    })
  );

  it.effect("falls back when the stored language is absent or unknown", () =>
    Effect.sync(() => {
      const missing = createI18n();
      assert.strictEqual(missing.current(), FALLBACK_LANGUAGE);

      localStorage.setItem(LANGUAGE_STORAGE_KEY, "xx");
      const unknown = createI18n();
      assert.strictEqual(unknown.current(), FALLBACK_LANGUAGE);
    })
  );

  it.effect("writes the React storage key and reports the change", () =>
    Effect.gen(function* changesLanguage() {
      const i18n = createI18n();
      const seen: Language[] = [];

      yield* i18n.language.pipe(
        Stream.tap((language) => {
          seen.push(language);
          return seen.length === 1 ? i18n.change("en") : Effect.void;
        }),
        Stream.take(2),
        Stream.runDrain
      );

      assert.deepStrictEqual(seen, ["ro", "en"]);
      assert.strictEqual(localStorage.getItem(LANGUAGE_STORAGE_KEY), "en");
      assert.strictEqual(i18n.current(), "en");
    })
  );

  it.effect("hands a language a second instance can read back", () =>
    Effect.gen(function* readsBack() {
      const first = createI18n();
      yield* first.change("hu");

      const second = createI18n();

      assert.strictEqual(second.current(), "hu");
      assert.deepStrictEqual(yield* firstLanguage(second), ["hu"]);
    })
  );

  it.effect("translates from the existing locale files", () =>
    Effect.sync(() => {
      assert.strictEqual(translate("ro", "nav.settings"), ro.nav.settings);
      assert.strictEqual(translate("en", "nav.settings"), en.nav.settings);
      assert.strictEqual(translate("de", "nav.settings"), de.nav.settings);
      assert.strictEqual(translate("en", "missing.key"), "missing.key");
    })
  );

  it.effect("interpolates into the message without HTML escaping", () =>
    Effect.sync(() => {
      assert.strictEqual(
        translate("ro", "test.scoreOf", {
          answered: 8,
          score: 80,
          total: 10,
        }),
        "80% — 8 din 10 răspunse"
      );
      assert.strictEqual(
        translate("en", "search.noResults", { query: "<b>bear</b>" }),
        "No questions match “<b>bear</b>”."
      );
    })
  );
});
