import { Context, Effect, Layer, Queue, Stream } from "effect";
import type { Scope } from "effect";
import type * as Cause from "effect/Cause";
import type { Store } from "tinybase";

import type {
  StoredAnswerContent,
  StoredQuestionContent,
} from "@/lib/db/custom-question-codec";
import {
  addCustomQuestion,
  addCustomQuestions,
  customQuestionsSnapshot,
  removeCustomQuestion,
  updateCustomQuestion,
} from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { getMedia } from "@/lib/db/media";
import {
  clearCategory,
  progressSnapshot,
  recordAnswer,
} from "@/lib/db/progress";
import type { QuizProgress } from "@/lib/db/progress";
import { userStore } from "@/lib/db/store";
import { LANGUAGES } from "@/lib/db/types";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "@/lib/db/types";
import { buildQuestionSetZip } from "@/lib/db/zip";

export interface AnswerInput {
  readonly id: string;
  readonly correct: boolean;
}

export interface UserDataShape {
  readonly progress: Stream.Stream<QuizProgress>;
  readonly customQuestions: Stream.Stream<readonly StoredCustomQuestion[]>;
  readonly mediaUrl: (id: MediaId) => Stream.Stream<string | undefined>;
  readonly recordAnswer: (input: AnswerInput) => Effect.Effect<void>;
  readonly resetProgress: (categoria: string) => Effect.Effect<void>;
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

const answerKeys = (question: StoredCustomQuestion): string[] => {
  const keys = new Set<string>();
  for (const language of LANGUAGES) {
    for (const key of Object.keys(question.content[language]?.ans ?? {})) {
      keys.add(key);
    }
  }
  return [...keys];
};

const correctKeys = (value: string): string[] =>
  value.replaceAll(",", "").split("").filter(Boolean);

const storedImage = async (imageId: MediaId): Promise<Blob | undefined> => {
  try {
    return await getMedia(imageId);
  } catch {
    return undefined;
  }
};

const contentFromStored = async (
  question: StoredCustomQuestion,
  pick: (content: StoredQuestionContent) => StoredAnswerContent | undefined
): Promise<CustomQuestionContent> => {
  const text: Partial<Record<Language, string>> = {};
  let imageId: MediaId | undefined;
  for (const language of LANGUAGES) {
    const content = question.content[language];
    if (content === undefined) {
      continue;
    }
    const item = pick(content);
    if (item === undefined) {
      continue;
    }
    text[language] = item.text;
    imageId ??= item.imageId;
  }
  const image = imageId === undefined ? undefined : await storedImage(imageId);
  return image === undefined ? { text } : { text, image };
};

const draftFromStored = async (
  question: StoredCustomQuestion
): Promise<CustomQuestionDraft> => {
  const keys = answerKeys(question);
  const contents = await Promise.all(
    keys.map((key) =>
      contentFromStored(question, (content) => content.ans[key])
    )
  );
  const ans: Record<string, CustomQuestionContent> = {};
  for (const [index, key] of keys.entries()) {
    ans[key] = contents[index];
  }
  return {
    categoria: question.categoria,
    correct: correctKeys(question.v),
    q: await contentFromStored(question, (content) => content.q),
    ans,
  };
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
    recordAnswer: (input) =>
      Effect.sync(() => {
        recordAnswer(input.id, input.correct, store);
      }),
    resetProgress: (categoria) =>
      Effect.sync(() => {
        clearCategory(categoria, store);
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
  static readonly layer = Layer.sync(UserData, () =>
    createUserData(userStore())
  );

  static layerFor(store: Store): Layer.Layer<UserData> {
    return Layer.succeed(UserData, createUserData(store));
  }
}
