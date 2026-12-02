import "fake-indexeddb/auto";
import { Query } from "@effect/ui";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Result, Stream } from "effect";
import type { AsyncResult } from "effect/reactivity/AsyncResult";
import type { MergeableStore } from "tinybase";
import { describe } from "vite-plus/test";

import { recordAnswer } from "@/lib/db/progress";
import type { QuizProgress } from "@/lib/db/progress";
import { createUserStore } from "@/lib/db/store";

import { Progress } from "./Progress.ts";

const layerFor = (store: MergeableStore) =>
  Layer.merge(Progress.layerFor(store), Query.layer());

const values = <A, R>(
  stream: Stream.Stream<AsyncResult<A, never>, never, R>
): Stream.Stream<A, never, R> =>
  stream.pipe(
    Stream.filterMap((result) =>
      result._tag === "Success" ? Result.succeed(result.value) : Result.failVoid
    )
  );

const progressValues = () => values(Progress.changes({}));

describe(Progress, () => {
  it.effect("emits the current progress as soon as a subscriber starts", () => {
    const store = createUserStore();
    recordAnswer("a-1", true, store);

    return Effect.gen(function* emitsCurrentProgress() {
      const seen = yield* progressValues().pipe(
        Stream.take(1),
        Stream.runCollect
      );

      assert.deepStrictEqual([...seen], [{ corecte: ["a-1"], gresite: [] }]);
    }).pipe(Effect.provide(layerFor(store)));
  });

  it.effect("emits a progress change written after it subscribed", () => {
    const store = createUserStore();

    return Effect.gen(function* emitsProgressChange() {
      const seen: QuizProgress[] = [];

      yield* progressValues().pipe(
        Stream.tap((progress) => {
          seen.push(progress);
          if (seen.length === 1) {
            recordAnswer("a-2", false, store);
          }
          return Effect.void;
        }),
        Stream.take(2),
        Stream.runDrain
      );

      assert.deepStrictEqual(seen, [
        { corecte: [], gresite: [] },
        { corecte: [], gresite: ["a-2"] },
      ]);
    }).pipe(Effect.provide(layerFor(store)));
  });

  it.effect("removes its TinyBase listener when the stream closes", () => {
    const store = createUserStore();

    return Effect.gen(function* closesProgressListener() {
      assert.strictEqual(store.getListenerStats().table, 0);

      yield* progressValues().pipe(
        Stream.tap(() =>
          Effect.sync(() => {
            assert.strictEqual(store.getListenerStats().table, 1);
          })
        ),
        Stream.take(1),
        Stream.runDrain
      );

      yield* Progress.invalidate({});
      yield* Effect.yieldNow;
      yield* Effect.yieldNow;

      assert.strictEqual(store.getListenerStats().table, 0);

      recordAnswer("a-3", true, store);
      assert.strictEqual(store.getListenerStats().table, 0);
    }).pipe(Effect.provide(layerFor(store)));
  });

  it.effect("shares one TinyBase listener between two subscribers", () => {
    const store = createUserStore();

    return Effect.gen(function* sharesProgressListener() {
      const first: QuizProgress[] = [];
      const second: QuizProgress[] = [];
      let wrote = false;

      const answerWhenBothRead = () => {
        assert.strictEqual(store.getListenerStats().table, 1);
        if (wrote || first.length === 0 || second.length === 0) {
          return;
        }
        wrote = true;
        recordAnswer("a-4", true, store);
      };

      yield* Stream.merge(
        progressValues().pipe(
          Stream.tap((progress) =>
            Effect.sync(() => {
              first.push(progress);
              answerWhenBothRead();
            })
          ),
          Stream.take(2)
        ),
        progressValues().pipe(
          Stream.tap((progress) =>
            Effect.sync(() => {
              second.push(progress);
              answerWhenBothRead();
            })
          ),
          Stream.take(2)
        )
      ).pipe(Stream.runDrain);

      assert.strictEqual(store.getListenerStats().table, 0);
      assert.deepStrictEqual(first, [
        { corecte: [], gresite: [] },
        { corecte: ["a-4"], gresite: [] },
      ]);
      assert.deepStrictEqual(second, [
        { corecte: [], gresite: [] },
        { corecte: ["a-4"], gresite: [] },
      ]);
    }).pipe(Effect.provide(layerFor(store)));
  });

  it.effect("emits a write merged from another store", () => {
    const store = createUserStore();
    const remote = createUserStore();
    recordAnswer("a-5", true, remote);

    return Effect.gen(function* emitsMergedWrite() {
      const seen: QuizProgress[] = [];

      yield* progressValues().pipe(
        Stream.tap((progress) => {
          seen.push(progress);
          if (seen.length === 1) {
            store.merge(remote);
          }
          return Effect.void;
        }),
        Stream.take(2),
        Stream.runDrain
      );

      assert.deepStrictEqual(seen, [
        { corecte: [], gresite: [] },
        { corecte: ["a-5"], gresite: [] },
      ]);
    }).pipe(Effect.provide(layerFor(store)));
  });
});
