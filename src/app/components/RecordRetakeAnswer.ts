import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { UserData } from "@/app/services/user-data.ts";

export class RecordRetakeAnswer extends Command.Service<RecordRetakeAnswer>()(
  "retake/RecordRetakeAnswer",
  { args: { id: Schema.String, correct: Schema.Boolean } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildRetakeAnswerRecorder() {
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
