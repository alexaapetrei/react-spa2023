import { Route } from "@effect/ui";
import { Effect, Option, Schema } from "effect";

import { CATEGORY_IDS } from "@/lib/categories";

const categoriaParam = Schema.String.pipe(
  Schema.withDecodingDefaultKey(Effect.succeed("b"))
);

const nrParam = Schema.String.pipe(
  Schema.withDecodingDefaultKey(Effect.succeed("0"))
);

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Sets: Route.make("/sets"),
  Categoria: Route.make("/categoria/:categoria/:nr", {
    params: { categoria: categoriaParam, nr: nrParam },
  }),
  Retake: Route.make("/retake/:categoria/:nr", {
    params: { categoria: categoriaParam, nr: nrParam },
  }),
  CustomQuestions: Route.make("/intrebari"),
  Search: Route.make("/search"),
  NotFound: Route.make("/*"),
});

export type AppRoute = typeof AppRoute.Type;

export const QuestionLocation = Schema.Union([
  Schema.TaggedStruct("Question", {
    categoria: Schema.String,
    nr: Schema.Int,
  }),
  Schema.TaggedStruct("InvalidCategory", { categoria: Schema.String }),
  Schema.TaggedStruct("InvalidNumber", { nr: Schema.String }),
]);

export type QuestionLocation = typeof QuestionLocation.Type;

export interface QuestionParams {
  readonly categoria: string;
  readonly nr: string;
}

export const parseQuestionLocation = ({
  categoria,
  nr,
}: QuestionParams): QuestionLocation => {
  const normalized = categoria.toLowerCase();
  if (!CATEGORY_IDS.includes(normalized)) {
    return { _tag: "InvalidCategory", categoria };
  }

  const number = Schema.decodeUnknownOption(Schema.NumberFromString)(nr);
  if (Option.isNone(number)) {
    return { _tag: "InvalidNumber", nr };
  }

  const decoded = Schema.decodeUnknownOption(Schema.Int)(number.value);
  if (Option.isNone(decoded) || decoded.value < 0) {
    return { _tag: "InvalidNumber", nr };
  }

  return { _tag: "Question", categoria: normalized, nr: decoded.value };
};

export const isPastLastQuestion = (nr: number, total: number): boolean =>
  nr >= total;
