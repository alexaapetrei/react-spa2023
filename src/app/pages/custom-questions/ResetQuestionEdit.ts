import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { UserData } from "@/app/services/user-data.ts";

export class ResetQuestionEdit extends Command.Service<ResetQuestionEdit>()(
  "customQuestions/ResetQuestionEdit",
  { args: { id: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildQuestionEditResetter() {
      const userData = yield* UserData;
      return ({ id }: { readonly id: string }) =>
        userData.deleteQuestionEdit(id);
    })
  );
}
