import { Route } from "@effect/ui";
import { Effect, Option, Schema } from "effect";

import { CATEGORY_IDS, categoryLabel } from "@/lib/categories";
import type { Language } from "@/lib/db/types";

import { translate } from "./services/i18n.ts";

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
  Search: Route.make("/search", {
    search: { q: Schema.optional(Schema.String) },
  }),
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

const titled = (label: string): string =>
  label.length === 0
    ? label
    : `${label[0]?.toUpperCase() ?? ""}${label.slice(1)}`;

const questionTitle = (
  language: Language,
  categoria: string,
  nr: string
): string => {
  const label = titled(translate(language, "common.question"));
  const location = parseQuestionLocation({ categoria, nr });
  return `${categoryLabel(categoria)} · ${
    location._tag === "Question" ? `${label} ${location.nr + 1}` : label
  }`;
};

export const documentTitle = (language: Language, route: AppRoute): string => {
  switch (route._tag) {
    case "Home": {
      return "UrsSur";
    }
    case "Sets": {
      return `${translate(language, "nav.sets")} · UrsSur`;
    }
    case "Categoria": {
      return `${questionTitle(
        language,
        route.params.categoria,
        route.params.nr
      )} · UrsSur`;
    }
    case "Retake": {
      return `${categoryLabel(
        route.params.categoria
      )} · ${translate(language, "nav.retake")} · UrsSur`;
    }
    case "CustomQuestions": {
      return `${titled(translate(language, "nav.myQuestions"))} · UrsSur`;
    }
    case "Search": {
      return `${titled(translate(language, "search.title"))} · UrsSur`;
    }
    default: {
      return `${titled(translate(language, "errorPage.heading"))} · UrsSur`;
    }
  }
};

export const isPastLastQuestion = (nr: number, total: number): boolean =>
  nr >= total;
