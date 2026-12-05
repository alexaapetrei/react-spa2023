import { Effect, Queue, Stream } from "effect";
import type { Store } from "tinybase";

export const tableStream = <A>(
  store: Store,
  tableIds: readonly string[],
  snapshot: () => A
): Stream.Stream<A> =>
  Stream.callback<A>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const listenerIds = tableIds.map((tableId) =>
          store.addTableListener(tableId, () => {
            Queue.offerUnsafe(queue, snapshot());
          })
        );
        Queue.offerUnsafe(queue, snapshot());
        return listenerIds;
      }),
      (listenerIds) =>
        Effect.sync(() => {
          for (const listenerId of listenerIds) {
            store.delListener(listenerId);
          }
        })
    )
  );
