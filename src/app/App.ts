import { Head, Router, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import { QuizPage } from "./pages/categoria/QuizPage.ts";
import { CustomQuestionsPage } from "./pages/custom-questions/CustomQuestionsPage.ts";
import { HomePage } from "./pages/HomePage.ts";
import { NotFoundPage } from "./pages/NotFoundPage.ts";
import { RetakePage } from "./pages/retake/RetakePage.ts";
import { SearchPage } from "./pages/search/SearchPage.ts";
import { SetsPage } from "./pages/SetsPage.ts";
import { AppRoute, parseQuestionLocation } from "./routes.ts";

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
});

const titles: Record<AppRoute["_tag"], string> = {
  Home: "UrsSur",
  Sets: "Seturi · UrsSur",
  Categoria: "Categoria · UrsSur",
  Retake: "Recapitulare · UrsSur",
  CustomQuestions: "Întrebări proprii · UrsSur",
  Search: "Căutare · UrsSur",
  NotFound: "Pagina nu a fost găsită · UrsSur",
};

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage,
}).make({
  init: ($) => ({ route: $.props.route }),
  update: ($, message) =>
    AppMessage.match(message, {
      ChangedRoute: ({ route }) => ({ route }),
    }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      AppMessage.ChangedRoute({ route })
    ),
  ],
  head: ({ model }) => [Head.title(titles[model.route._tag])],
  view: (h, { route }) =>
    AppRoute.match(route, {
      Home: (current) => HomePage(h, { key: AppRoute.printPath(current) }),
      Sets: (current) => SetsPage(h, { key: AppRoute.printPath(current) }),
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
      Search: (current) => SearchPage(h, { key: AppRoute.printPath(current) }),
      NotFound: (current) =>
        NotFoundPage(h, { key: AppRoute.printPath(current) }),
    }),
});
