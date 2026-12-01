import { Effect } from "effect";

import { validateDraft } from "@/lib/db/custom-question-codec";
import { addCustomQuestions } from "@/lib/db/custom-questions";
import { migrateLegacy } from "@/lib/db/migrate-legacy";
import { ready } from "@/lib/db/runtime";
import type { CustomQuestionDraft } from "@/lib/db/types";

const ignoreFailure = (): undefined => undefined;

const writeLegacyDrafts = async (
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
    await addCustomQuestions(valid);
  }
};

export const boot: Effect.Effect<void> = Effect.gen(function* bootSequence() {
  yield* Effect.promise(() => ready().catch(ignoreFailure));
  yield* Effect.promise(() =>
    migrateLegacy(writeLegacyDrafts).catch(ignoreFailure)
  );
});
