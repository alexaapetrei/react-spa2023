import { Head, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema, Stream } from "effect";

import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { AppShell } from "./components/AppShell.ts";
import { QuizPage } from "./pages/categoria/QuizPage.ts";
import { CustomQuestionsPage } from "./pages/custom-questions/CustomQuestionsPage.ts";
import { HomePage } from "./pages/HomePage.ts";
import { NotFoundPage } from "./pages/NotFoundPage.ts";
import { RetakePage } from "./pages/retake/RetakePage.ts";
import { SearchPage } from "./pages/search/SearchPage.ts";
import { SetsPage } from "./pages/SetsPage.ts";
import { AppRoute, parseQuestionLocation } from "./routes.ts";
import { I18n, currentLanguage, translate } from "./services/i18n.ts";

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
});

const titled = (label: string): string =>
  label.length === 0
    ? label
    : `${label[0]?.toUpperCase() ?? ""}${label.slice(1)}`;

const documentTitle = (language: Language, route: AppRoute): string => {
  switch (route._tag) {
    case "Home": {
      return "UrsSur";
    }
    case "Sets": {
      return `${translate(language, "nav.sets")} · UrsSur`;
    }
    case "Categoria": {
      return `${titled(translate(language, "common.category"))} · UrsSur`;
    }
    case "Retake": {
      return `${titled(translate(language, "nav.retake"))} · UrsSur`;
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

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    route: AppRoute,
    language: Schema.Literals(LANGUAGES),
  }),
  message: AppMessage,
}).make({
  init: ($) => ({ route: $.props.route, language: currentLanguage() }),
  update: ($, message) =>
    AppMessage.match(message, {
      ChangedRoute: ({ route }) => $.evolve({ route }),
      ChangedLanguage: ({ language }) => $.evolve({ language }),
    }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      AppMessage.ChangedRoute({ route })
    ),
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) => AppMessage.ChangedLanguage({ language }))
      )
    ),
  ],
  head: ({ model }) => [Head.title(documentTitle(model.language, model.route))],
  view: (h, model) =>
    AppShell(h, {
      key: "shell",
      props: { route: model.route },
      slots: {
        content: h.div.class("contents").children(
          AppRoute.match(model.route, {
            Home: (current) =>
              HomePage(h, { key: AppRoute.printPath(current) }),
            Sets: (current) =>
              SetsPage(h, { key: AppRoute.printPath(current) }),
            Categoria: (current) =>
              QuizPage(h, {
                key: AppRoute.printPath(current),
                props: { location: parseQuestionLocation(current.params) },
              }),
            Retake: (current) =>
              RetakePage(h, {
                key: AppRoute.printPath(current),
                props: { location: parseQuestionLocation(current.params) },
              }),
            CustomQuestions: (current) =>
              CustomQuestionsPage(h, { key: AppRoute.printPath(current) }),
            Search: (current) =>
              SearchPage(h, { key: AppRoute.printPath(current) }),
            NotFound: (current) =>
              NotFoundPage(h, { key: AppRoute.printPath(current) }),
          })
        ),
      },
    }),
});
