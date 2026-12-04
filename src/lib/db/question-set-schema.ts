import { Schema } from "effect";

import { LANGUAGES } from "./types.ts";

const QUESTION_SET_FORMAT = "first-principles-question-set";

const LocalizedText = Schema.Struct({
  ro: Schema.optionalKey(Schema.String),
  en: Schema.optionalKey(Schema.String),
  de: Schema.optionalKey(Schema.String),
  hu: Schema.optionalKey(Schema.String),
});

const Content = Schema.Struct({
  text: LocalizedText,
  image: Schema.optionalKey(Schema.String),
});

const Category = Schema.Struct({
  id: Schema.String,
  labels: LocalizedText,
});

const Answers = Schema.Record(Schema.String, Content);

const Question = Schema.Struct({
  category: Schema.String,
  primaryLanguage: Schema.Literals(LANGUAGES),
  correct: Schema.Array(Schema.String),
  question: Content,
  answers: Answers,
});

const Edit = Schema.Struct({
  id: Schema.String,
  category: Schema.String,
  updatedAt: Schema.optionalKey(Schema.Number),
  primaryLanguage: Schema.Literals(LANGUAGES),
  correct: Schema.Array(Schema.String),
  question: Content,
  answers: Answers,
});

const BuiltinContent = Schema.Struct({
  text: Schema.String,
  image: Schema.optionalKey(Schema.String),
});

const BuiltinLanguage = Schema.Struct({
  correct: Schema.Array(Schema.String),
  question: BuiltinContent,
  answers: Schema.Record(Schema.String, BuiltinContent),
});

const Builtin = Schema.Struct({
  id: Schema.String,
  category: Schema.String,
  image: Schema.optionalKey(Schema.String),
  languages: Schema.Struct({
    ro: Schema.optionalKey(BuiltinLanguage),
    en: Schema.optionalKey(BuiltinLanguage),
    de: Schema.optionalKey(BuiltinLanguage),
    hu: Schema.optionalKey(BuiltinLanguage),
  }),
});

export const QuestionSetV3 = Schema.Struct({
  format: Schema.Literal(QUESTION_SET_FORMAT),
  version: Schema.Literal(3),
  categories: Schema.optionalKey(Schema.Array(Category)),
  questions: Schema.optionalKey(Schema.Array(Question)),
  edits: Schema.optionalKey(Schema.Array(Edit)),
  builtins: Schema.optionalKey(Schema.Array(Builtin)),
});

export type QuestionSetV3 = typeof QuestionSetV3.Type;
export type QuestionSetV3Question = typeof Question.Type;
export type QuestionSetV3Edit = typeof Edit.Type;
export type QuestionSetV3Builtin = typeof Builtin.Type;
export type QuestionSetV3BuiltinLanguage = typeof BuiltinLanguage.Type;
export type QuestionSetV3Content = typeof Content.Type;
