import { UiSchema } from "@effect/ui";
import { Schema } from "effect";

import { LANGUAGES, MediaIdSchema } from "@/lib/db/types";
import type { Language, MediaId } from "@/lib/db/types";

const LocalizedText = Schema.Record(Schema.Literals(LANGUAGES), Schema.String);

export const ContentFields = Schema.Struct({
  text: LocalizedText,
  imageId: Schema.NullOr(MediaIdSchema),
});

export interface ContentFields {
  readonly text: Record<Language, string>;
  readonly imageId: MediaId | null;
}

export const QuestionFields = Schema.Struct({
  editingId: Schema.NullOr(Schema.String),
  builtIn: Schema.Boolean,
  categoria: Schema.String,
  primaryLang: Schema.Literals(LANGUAGES),
  question: ContentFields,
  answers: Schema.Array(ContentFields),
  correct: Schema.Array(Schema.String),
});

export type QuestionFields = typeof QuestionFields.Type;

export const QuestionFormMessage = UiSchema.TaggedEnum({
  ChangedUiLanguage: { language: Schema.Literals(LANGUAGES) },
  PickedContentLanguage: { language: Schema.Literals(LANGUAGES) },
  ToggledAddLanguage: {},
  AddedLanguage: { language: Schema.Literals(LANGUAGES) },
  PickedCategory: { categoria: Schema.String },
  ChangedCategory: { categoria: Schema.NullOr(Schema.String) },
  UpdatedQuestionText: { value: Schema.String },
  UpdatedAnswerText: { index: Schema.Number, value: Schema.String },
  PressedAddAnswer: {},
  RequestedRemoveAnswer: { index: Schema.Number },
  CancelledRemoveAnswer: {},
  PressedRemoveAnswer: { index: Schema.Number },
  ToggledCorrectAnswer: { key: Schema.String },
  OpenedImageDialog: { slot: Schema.String },
  ClosedImageDialog: {},
  CropReady: { slot: Schema.String },
  AppliedCrop: { slot: Schema.String, file: Schema.instanceOf(File) },
  FailedCrop: { slot: Schema.String },
  ChoseImage: {
    slot: Schema.String,
    files: Schema.Array(Schema.instanceOf(File)),
  },
  RemovedImage: { slot: Schema.String },
  SucceededUploadImage: { slot: Schema.String, imageId: MediaIdSchema },
  FailedUploadImage: { slot: Schema.String },
  LoadedSource: { fields: QuestionFields },
  FailedLoadSource: { reason: Schema.String },
  SubmittedForm: {},
  SucceededSaveQuestion: { id: Schema.String, label: Schema.String },
  FailedSaveQuestion: { reason: Schema.String },
  PressedCancelEdit: {},
  ReportedFormState: {},
  ResetSource: {},
});
