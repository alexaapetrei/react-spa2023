import { Effect, Queue, Stream } from "effect";
import type { Store } from "tinybase";

export const valueStream = <A>(
  store: Store,
  valueId: string,
  snapshot: () => A
): Stream.Stream<A> =>
  Stream.callback<A>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const listenerId = store.addValueListener(valueId, () => {
          Queue.offerUnsafe(queue, snapshot());
        });
        Queue.offerUnsafe(queue, snapshot());
        return listenerId;
      }),
      (listenerId) => Effect.sync(() => store.delListener(listenerId))
    )
  );
