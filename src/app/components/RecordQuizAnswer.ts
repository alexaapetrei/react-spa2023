import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { UserData } from "@/app/services/user-data.ts";

export class RecordQuizAnswer extends Command.Service<RecordQuizAnswer>()(
  "categoria/RecordQuizAnswer",
  { args: { id: Schema.String, correct: Schema.Boolean } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildAnswerRecorder() {
      const userData = yield* UserData;
      return ({
        id,
        correct,
      }: {
        readonly id: string;
        readonly correct: boolean;
      }) => userData.recordAnswer({ id, correct });
    })
  );
}
