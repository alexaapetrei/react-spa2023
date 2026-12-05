import { Command } from "@effect/ui";
import { Effect, Exit, Schema } from "effect";

import { UserData } from "@/app/services/user-data.ts";

import { optimizeImage } from "./image.ts";
import { QuestionFormMessage } from "./messages.ts";

export class UploadQuestionImage extends Command.Service<UploadQuestionImage>()(
  "customQuestions/UploadQuestionImage",
  {
    args: { slot: Schema.String, file: Schema.instanceOf(File) },
    mode: "switch",
    success: QuestionFormMessage,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildImageUploader() {
      const userData = yield* UserData;
      return ({ slot, file }: { readonly slot: string; readonly file: File }) =>
        Effect.gen(function* uploadImage() {
          const stored = yield* Effect.exit(
            Effect.gen(function* storeImage() {
              const optimized = yield* Effect.promise(
                async () => await optimizeImage(file)
              );
              return yield* userData.uploadImage(optimized);
            })
          );
          return Exit.isSuccess(stored)
            ? QuestionFormMessage.SucceededUploadImage({
                slot,
                imageId: stored.value,
              })
            : QuestionFormMessage.FailedUploadImage({ slot });
        });
    })
  );
}
