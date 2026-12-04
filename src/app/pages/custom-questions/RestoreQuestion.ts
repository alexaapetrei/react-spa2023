import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { UserData } from "@/app/services/user-data.ts";
import type { StoredCustomQuestion } from "@/lib/db/custom-question-codec";
import { isStoredQuestion } from "@/lib/db/stored-questions";

const StoredQuestion = Schema.declare(isStoredQuestion);

export const RestoreQuestionArgs = Schema.Struct({
  kind: Schema.Literals(["deleted", "reset"]),
  question: StoredQuestion,
});

export interface RestoreQuestionArgs {
  readonly kind: "deleted" | "reset";
  readonly question: StoredCustomQuestion;
}

export class RestoreQuestion extends Command.Service<RestoreQuestion>()(
  "customQuestions/RestoreQuestion",
  { args: RestoreQuestionArgs }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildQuestionRestorer() {
      const userData = yield* UserData;
      return (args: RestoreQuestionArgs) =>
        args.kind === "deleted"
          ? userData.restoreCustomQuestion(args.question)
          : userData.restoreQuestionEdit(args.question);
    })
  );
}
