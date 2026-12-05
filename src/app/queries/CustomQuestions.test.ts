import "fake-indexeddb/auto";
import { Query } from "@effect/ui";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Result, Stream } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";
import { describe } from "vite-plus/test";

import { addCustomQuestion } from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { createUserStore } from "@/lib/db/store";
import type { CustomQuestionDraft } from "@/lib/db/types";

import { CustomQuestions } from "./CustomQuestions.ts";

const layerFor = (store: MergeableStore) =>
  Layer.merge(CustomQuestions.layerFor(store), Query.layer());

const values = <A, R>(
  stream: Stream.Stream<AsyncResult<A>, never, R>
): Stream.Stream<A, never, R> =>
  stream.pipe(
    Stream.filterMap((result) =>
      result._tag === "Success" ? Result.succeed(result.value) : Result.failVoid
    )
  );

const questionValues = () => values(CustomQuestions.changes({}));

const draft = (): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: { text: { ro: "Intrebare" } },
  ans: {
    a: { text: { ro: "Raspuns A" } },
    b: { text: { ro: "Raspuns B" } },
  },
});

describe(CustomQuestions, () => {
  it.effect("emits the current custom questions and later writes", () => {
    const store = createUserStore();

    return Effect.gen(function* emitsCustomQuestions() {
      const seen: (readonly StoredCustomQuestion[])[] = [];

      yield* questionValues().pipe(
        Stream.tap((questions) => {
          seen.push(questions);
          return seen.length === 1
            ? Effect.promise(
                async () => await addCustomQuestion(draft(), store)
              )
            : Effect.void;
        }),
        Stream.take(2),
        Stream.runDrain
      );

      assert.strictEqual(seen.length, 2);
      assert.deepStrictEqual(seen[0], []);
      assert.deepStrictEqual(
        seen[1]?.map((question) => question.categoria),
        ["a"]
      );
    }).pipe(Effect.provide(layerFor(store)));
  });

  it.effect("removes both TinyBase listeners when the stream closes", () => {
    const store = createUserStore();

    return Effect.gen(function* closesCustomQuestionListeners() {
      assert.strictEqual(store.getListenerStats().table, 0);

      yield* questionValues().pipe(
        Stream.tap(() =>
          Effect.sync(() => {
            assert.strictEqual(store.getListenerStats().table, 2);
          })
        ),
        Stream.take(1),
        Stream.runDrain
      );

      yield* CustomQuestions.invalidate({});
      yield* Effect.yieldNow;
      yield* Effect.yieldNow;

      assert.strictEqual(store.getListenerStats().table, 0);
    }).pipe(Effect.provide(layerFor(store)));
  });
});
