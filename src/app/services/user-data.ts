import { Context, Effect, Layer, Queue, Stream } from "effect";
import type { Scope } from "effect";
import type * as Cause from "effect/Cause";
import type { MergeableStore, Store } from "tinybase";

import { draftFromStored } from "@/lib/db/custom-question-codec";
import {
  addCustomQuestion,
  addCustomQuestions,
  customQuestionsSnapshot,
  removeCustomQuestion,
  updateCustomQuestion,
} from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { getMedia, putMedia } from "@/lib/db/media";
import {
  clearAllProgress,
  clearCategory,
  progressSnapshot,
  recordAnswer,
} from "@/lib/db/progress";
import type { QuizProgress } from "@/lib/db/progress";
import type { CustomQuestionDraft, MediaId } from "@/lib/db/types";
import { buildQuestionSetZip } from "@/lib/db/zip";

import { UserStore } from "./user-store.ts";

export interface AnswerInput {
  readonly id: string;
  readonly correct: boolean;
}

export interface UserDataShape {
  readonly progress: Stream.Stream<QuizProgress>;
  readonly customQuestions: Stream.Stream<readonly StoredCustomQuestion[]>;
  readonly mediaUrl: (id: MediaId) => Stream.Stream<string | undefined>;
  readonly uploadImage: (blob: Blob) => Effect.Effect<MediaId>;
  readonly recordAnswer: (input: AnswerInput) => Effect.Effect<void>;
  readonly resetProgress: (categoria: string) => Effect.Effect<void>;
  readonly resetAllProgress: () => Effect.Effect<void>;
  readonly saveCustomQuestion: (
    draft: CustomQuestionDraft
  ) => Effect.Effect<StoredCustomQuestion>;
  readonly deleteCustomQuestion: (id: string) => Effect.Effect<void>;
  readonly importSet: (
    drafts: readonly CustomQuestionDraft[]
  ) => Effect.Effect<number>;
  readonly exportSet: () => Effect.Effect<Blob>;
}

const storeStream = <A>(
  store: Store,
  tableIds: readonly string[],
  snapshot: () => A
): Stream.Stream<A> => {
  let latest: { readonly value: A } | undefined;
  let listenerIds: readonly string[] = [];
  const queues = new Set<Queue.Queue<A, Cause.Done>>();

  const publish = (): void => {
    const value = snapshot();
    if (latest !== undefined && latest.value === value) {
      return;
    }
    latest = { value };
    for (const queue of queues) {
      Queue.offerUnsafe(queue, value);
    }
  };

  const detach = (): void => {
    for (const listenerId of listenerIds) {
      store.delListener(listenerId);
    }
    listenerIds = [];
    latest = undefined;
  };

  const connect = (
    queue: Queue.Queue<A, Cause.Done>
  ): Effect.Effect<unknown, never, Scope.Scope> =>
    Effect.acquireRelease(
      Effect.sync(() => {
        if (queues.size === 0) {
          snapshot();
          listenerIds = tableIds.map((tableId) =>
            store.addTableListener(tableId, publish)
          );
        }
        queues.add(queue);
        if (latest === undefined) {
          publish();
        } else {
          Queue.offerUnsafe(queue, latest.value);
        }
      }),
      () =>
        Effect.sync(() => {
          queues.delete(queue);
          if (queues.size === 0) {
            detach();
          }
        })
    );

  return Stream.callback(connect);
};

const createMediaUrl = (id: MediaId): Stream.Stream<string | undefined> =>
  Stream.callback<string | undefined>((queue) =>
    Effect.gen(function* publishMediaUrl() {
      const url = yield* Effect.promise(
        async (): Promise<string | undefined> => {
          try {
            const blob = await getMedia(id);
            return blob === undefined ? undefined : URL.createObjectURL(blob);
          } catch {
            return undefined;
          }
        }
      );
      if (url !== undefined) {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            URL.revokeObjectURL(url);
          })
        );
      }
      Queue.offerUnsafe(queue, url);
      yield* Effect.never;
    })
  );

const saveQuestion = (
  store: Store,
  draft: CustomQuestionDraft
): Effect.Effect<StoredCustomQuestion> =>
  Effect.promise(async () => {
    if (draft.id === undefined) {
      return await addCustomQuestion(draft, store);
    }
    const updated = await updateCustomQuestion(draft.id, draft, store);
    if (updated === undefined) {
      throw new Error(`No custom question with the id "${draft.id}".`);
    }
    return updated;
  });

const createUserData = (store: Store): UserDataShape => {
  const progress = storeStream(store, ["progress"], () =>
    progressSnapshot(store)
  );
  const customQuestions = storeStream(
    store,
    ["customQuestions", "customContent"],
    () => customQuestionsSnapshot(store)
  );

  return {
    progress,
    customQuestions,
    mediaUrl: createMediaUrl,
    uploadImage: (blob) => Effect.promise(() => putMedia(blob, store)),
    recordAnswer: (input) =>
      Effect.sync(() => {
        recordAnswer(input.id, input.correct, store);
      }),
    resetProgress: (categoria) =>
      Effect.sync(() => {
        clearCategory(categoria, store);
      }),
    resetAllProgress: () =>
      Effect.sync(() => {
        clearAllProgress(store);
      }),
    saveCustomQuestion: (draft) => saveQuestion(store, draft),
    deleteCustomQuestion: (id) =>
      Effect.promise(() => removeCustomQuestion(id, store)),
    importSet: (drafts) =>
      Effect.promise(async () => {
        const added = await addCustomQuestions(drafts, store);
        return added.length;
      }),
    exportSet: () =>
      Effect.promise(async () => {
        const drafts = await Promise.all(
          customQuestionsSnapshot(store).map(draftFromStored)
        );
        return await buildQuestionSetZip(drafts);
      }),
  };
};

export class UserData extends Context.Service<UserData, UserDataShape>()(
  "UserData"
) {
  static readonly layer = Layer.effect(
    UserData,
    Effect.gen(function* createUserDataService() {
      const store = yield* UserStore;
      return createUserData(store);
    })
  );

  static layerFor(store: MergeableStore): Layer.Layer<UserData> {
    return UserData.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}
