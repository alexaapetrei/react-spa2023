import { Query, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Locator, Play, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { beforeEach, describe } from "vite-plus/test";

import { LoadCategoria } from "@/app/queries/LoadCategoria";
import {
  I18n,
  createI18n,
  currentLanguage,
  translate,
} from "@/app/services/i18n";
import { DATASET_VERSION } from "@/lib/db/schema";
import { corpusStore, userStore } from "@/lib/db/store";
import { LANGUAGES } from "@/lib/db/types";
import en from "@/locales/en/tr.json";
import ro from "@/locales/ro/tr.json";

const seedCorpus = (): void => {
  const corpus = corpusStore();
  corpus.setRow("questions", "lang-ro", {
    id: "lang-ro",
    categoria: "lang",
    correct: "a",
    i: 0,
    ro: { q: "Întrebare în română", ans: { a: "Da" } },
    en: { q: "Question in English", ans: { a: "Yes" } },
  });
  userStore().setValue("datasetVersion", DATASET_VERSION);
};

seedCorpus();

let mounts = 0;

const LanguageProbeMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
});

const LanguageProbe = Html.component({
  name: "LanguageProbe",
  model: Schema.Struct({ language: Schema.Literals(LANGUAGES) }),
  message: LanguageProbeMessage,
  queries: {
    categoria: {
      query: LoadCategoria,
      args: ({ model }) => ({ language: model.language }),
    },
  },
}).make({
  init: () => {
    mounts += 1;
    return { language: currentLanguage() };
  },
  update: ($, message) =>
    LanguageProbeMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          LanguageProbeMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) =>
    h.p(
      AsyncResult.match(h.queries.categoria, {
        onInitial: () => "loading",
        onFailure: () => "failed",
        onSuccess: ({ value }) =>
          `${translate(model.language, "nav.settings")} ${
            value.lang?.[0]?.q ?? ""
          }`,
      })
    ),
});

const layer = Layer.mergeAll(
  I18n.layerFor(createI18n()),
  LoadCategoria.layer,
  Query.layer()
);

describe("language to LoadCategoria args", () => {
  beforeEach(() => {
    localStorage.clear();
    mounts = 0;
  });

  it.effect("changes the query args when the language changes", () =>
    Effect.gen(function* wiresLanguage() {
      const i18n = yield* I18n;
      const play = yield* Play.make(LanguageProbe, {});

      assert.strictEqual(mounts, 1);

      const roEntry = play.root.entry(LoadCategoria, { language: "ro" });
      assert.ok(roEntry !== undefined);
      assert.ok(AsyncResult.isSuccess(roEntry.view));
      assert.strictEqual(roEntry.watchers, 1);
      yield* play
        .expect(Locator.text(`${ro.nav.settings} Întrebare în română`))
        .toExist();

      yield* i18n.change("en");
      yield* TestHost.settle;

      const enEntry = play.root.entry(LoadCategoria, { language: "en" });
      assert.ok(enEntry !== undefined);
      assert.ok(AsyncResult.isSuccess(enEntry.view));
      assert.strictEqual(enEntry.watchers, 1);
      assert.strictEqual(
        play.root.entry(LoadCategoria, { language: "ro" })?.watchers,
        0
      );
      yield* play
        .expect(Locator.text(`${en.nav.settings} Question in English`))
        .toExist();

      assert.strictEqual(mounts, 1);
      assert.deepStrictEqual(
        play.root
          .fetches()
          .map((entry) => entry.logKey)
          .toSorted(),
        ['{"language":"en"}', '{"language":"ro"}']
      );
    }).pipe(
      Effect.scoped,
      Effect.provide(layer.pipe(Layer.provideMerge(TestHost.layer())))
    )
  );
});
