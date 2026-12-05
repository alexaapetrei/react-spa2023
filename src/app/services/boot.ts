import { Data, Effect } from "effect";
import type { MergeableStore } from "tinybase";

import { validateDraft } from "@/lib/db/custom-question-codec";
import { addCustomQuestions } from "@/lib/db/custom-questions";
import { migrateLegacy } from "@/lib/db/migrate-legacy";
import { StoreRuntime } from "@/lib/db/runtime";
import type { CustomQuestionDraft } from "@/lib/db/types";

export class BootError extends Data.TaggedError("BootError")<{
  readonly reason: unknown;
}> {}

const writeLegacyDrafts = async (
  store: MergeableStore,
  drafts: readonly CustomQuestionDraft[]
): Promise<void> => {
  const valid = drafts.filter((draft) => {
    try {
      validateDraft(draft);
      return true;
    } catch {
      return false;
    }
  });
  if (valid.length > 0) {
    await addCustomQuestions(valid, store);
  }
};

const migrate = (store: MergeableStore): Effect.Effect<void, BootError> =>
  Effect.tryPromise({
    try: async () =>
      await migrateLegacy(async (drafts) => {
        await writeLegacyDrafts(store, drafts);
      }, store),
    catch: (reason) => new BootError({ reason }),
  }).pipe(Effect.asVoid);

export const boot: Effect.Effect<void, BootError, StoreRuntime> = Effect.gen(
  function* bootSequence() {
    const { store } = yield* StoreRuntime;
    yield* migrate(store);
  }
);
