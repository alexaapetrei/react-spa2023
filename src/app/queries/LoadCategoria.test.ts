import { Query } from "@effect/ui";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { LoadCategoria } from "@/app/queries/LoadCategoria";
import { DATASET_VERSION } from "@/lib/db/schema";
import { corpusStore, userStore } from "@/lib/db/store";

const seedCorpus = (): void => {
  const corpus = corpusStore();
  corpus.setRow("questions", "probe-en", {
    id: "probe-en",
    categoria: "probe",
    correct: "a",
    i: 1,
    ro: { q: "Ro doi", ans: { a: "Da", b: "Nu" } },
    en: { q: "En two", ans: { a: "Yes", b: "No" } },
  });
  corpus.setRow("questions", "probe-ro", {
    id: "probe-ro",
    categoria: "probe",
    correct: "a",
    i: 0,
    ro: { q: "Ro unu", ans: { a: "Da", b: "Nu" } },
  });
  userStore().setValue("datasetVersion", DATASET_VERSION);
};

seedCorpus();

const layer = Layer.merge(LoadCategoria.layer, Query.layer());

it.effect("returns one cached projection for one language", () =>
  Effect.gen(function* readsCategoria() {
    const first = yield* LoadCategoria.get({ language: "ro" });
    const second = yield* LoadCategoria.get({ language: "ro" });

    assert.strictEqual(first, second);
    assert.deepStrictEqual(
      first.probe.map((question) => question.id).toSorted(),
      ["probe-en", "probe-ro"]
    );
    assert.strictEqual(
      first.probe.find((question) => question.id === "probe-en")?.q,
      "Ro doi"
    );
  }).pipe(Effect.provide(layer))
);

it.effect("keeps one projection per language key", () =>
  Effect.gen(function* readsTwoLanguages() {
    const ro = yield* LoadCategoria.get({ language: "ro" });
    const en = yield* LoadCategoria.get({ language: "en" });
    const roAgain = yield* LoadCategoria.get({ language: "ro" });

    assert.notStrictEqual(ro, en);
    assert.strictEqual(ro, roAgain);
    assert.deepStrictEqual(
      en.probe.map((question) => question.id),
      ["probe-en"]
    );
    assert.strictEqual(en.probe[0].q, "En two");
  }).pipe(Effect.provide(layer))
);
