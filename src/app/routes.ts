import { Route } from "@effect/ui";
import { Effect, Option, Schema } from "effect";

import { categoryLabel } from "@/lib/categories";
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
  CustomQuestions: Route.make("/intrebari", {
    search: { category: Schema.optional(Schema.String) },
  }),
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
  const normalized = categoria.trim().toLowerCase();
  if (normalized.length === 0) {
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
  nr: string,
  label: string
): string => {
  const location = parseQuestionLocation({ categoria, nr });
  const questionName = titled(translate(language, "common.question"));
  return `${label} · ${
    location._tag === "Question"
      ? `${questionName} ${location.nr + 1}`
      : questionName
  }`;
};

export const documentTitle = (
  language: Language,
  route: AppRoute,
  categoryLabelText?: string
): string => {
  switch (route._tag) {
    case "Home": {
      return "UrsSur";
    }
    case "Sets": {
      return `${translate(language, "nav.sets")} · UrsSur`;
    }
    case "Categoria": {
      const label = categoryLabelText ?? categoryLabel(route.params.categoria);
      return `${questionTitle(
        language,
        route.params.categoria,
        route.params.nr,
        label
      )} · UrsSur`;
    }
    case "Retake": {
      const label = categoryLabelText ?? categoryLabel(route.params.categoria);
      return `${label} · ${translate(language, "nav.retake")} · UrsSur`;
    }
    case "CustomQuestions": {
      return `${titled(translate(language, "nav.myQuestions"))} · UrsSur`;
    }
    case "Search": {
      return `${titled(translate(language, "search.title"))} · UrsSur`;
    }
    case "NotFound": {
      return `${titled(translate(language, "errorPage.heading"))} · UrsSur`;
    }
    default: {
      const exhaustive: never = route;
      return exhaustive;
    }
  }
};

export const isPastLastQuestion = (nr: number, total: number): boolean =>
  nr >= total;
