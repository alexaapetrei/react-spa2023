import { Query } from "@effect/ui";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { LoadCategoria } from "@/app/queries/LoadCategoria";

const layer = Layer.merge(LoadCategoria.layer, Query.layer());

it.effect("projects the corpus once per language", () =>
  Effect.gen(function* readsCategoria() {
    const ro = yield* LoadCategoria.get({ language: "ro" });
    const roAgain = yield* LoadCategoria.get({ language: "ro" });
    const en = yield* LoadCategoria.get({ language: "en" });

    assert.strictEqual(ro, roAgain);
    assert.notStrictEqual(ro, en);
    assert.deepStrictEqual(
      en.a?.map((question) => question.id),
      ro.a?.map((question) => question.id)
    );
    assert.ok((ro.a?.length ?? 0) > 0);
  }).pipe(Effect.provide(layer))
);
