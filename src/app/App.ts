import {
  Command,
  Component,
  Head,
  Router,
  Subscription,
  UiSchema,
} from "@effect/ui";
import { Html, HtmlHead } from "@effect/ui/html";
import { Schema, Stream } from "effect";

import { labelOf } from "@/lib/db/categories";
import { LANGUAGES } from "@/lib/db/types";

import { AppShell } from "./components/AppShell.ts";
import { QuizPage } from "./pages/categoria/QuizPage.ts";
import { CustomQuestionsPage } from "./pages/custom-questions/CustomQuestionsPage.ts";
import { HomePage } from "./pages/HomePage.ts";
import { NotFoundPage } from "./pages/NotFoundPage.ts";
import { RetakePage } from "./pages/retake/RetakePage.ts";
import { SearchPage } from "./pages/search/SearchPage.ts";
import { SetsPage } from "./pages/SetsPage.ts";
import { Categories, categoriesOf } from "./queries/Categories.ts";
import { AppRoute, documentTitle, parseQuestionLocation } from "./routes.ts";
import { I18n, currentLanguage } from "./services/i18n.ts";
import { RememberCategory } from "./services/remember-category.ts";
import {
  RESOLVED_THEMES,
  ThemeService,
  currentResolvedTheme,
} from "./services/theme.ts";
import type { ResolvedTheme } from "./services/theme.ts";

const THEME_COLORS = {
  light: "#82ff89",
  dark: "#000000",
} satisfies Record<ResolvedTheme, string>;

const themeColor = (resolved: ResolvedTheme): string => THEME_COLORS[resolved];

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedResolvedTheme: { resolved: Schema.Literals(RESOLVED_THEMES) },
  OpenedCategory: { id: Schema.String },
});

const openedCategory = (route: AppRoute): string | undefined => {
  if (route._tag === "Categoria" || route._tag === "Retake") {
    const id = route.params.categoria.trim().toLowerCase();
    return id.length === 0 ? undefined : id;
  }
  return route._tag === "CustomQuestions" ? route.search.category : undefined;
};

const AppBase = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    route: AppRoute,
    language: Schema.Literals(LANGUAGES),
    resolved: Schema.Literals(RESOLVED_THEMES),
  }),
  message: AppMessage,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
  },
}).make({
  init: ($) => ({
    route: $.props.route,
    language: currentLanguage(),
    resolved: currentResolvedTheme(),
  }),
  update: ($, message) =>
    AppMessage.match(message, {
      ChangedRoute: ({ route }) => $.evolve({ route }),
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedResolvedTheme: ({ resolved }) => $.evolve({ resolved }),
      OpenedCategory: ({ id }) =>
        $.run(RememberCategory.make({ id }).pipe(Command.asNoop)),
    }),
  subscriptions: ({ model }) => {
    const opened = openedCategory(model.route);
    return [
      Router.subscription(AppRoute, model.route, (route) =>
        AppMessage.ChangedRoute({ route })
      ),
      opened === undefined
        ? undefined
        : Subscription.make("openedCategory", opened, (id) =>
            Stream.make(AppMessage.OpenedCategory({ id }))
          ),
      Router.prefetch(AppRoute, {
        Home: () => [],
        Sets: () => [],
        Categoria: ({ params }) => [
          Router.page(QuizPage, {
            location: parseQuestionLocation(params),
          }),
        ],
        Retake: () => [],
        CustomQuestions: () => [],
        Search: () => [],
        NotFound: () => [],
      }),
      Subscription.make(
        "language",
        Stream.fromEffect(I18n).pipe(
          Stream.flatMap((i18n) => i18n.language),
          Stream.map((language) => AppMessage.ChangedLanguage({ language }))
        )
      ),
      Subscription.make(
        "resolvedTheme",
        Stream.fromEffect(ThemeService).pipe(
          Stream.flatMap((service) => service.resolved),
          Stream.map((resolved) =>
            AppMessage.ChangedResolvedTheme({ resolved })
          )
        )
      ),
    ];
  },
  head: ({ model, queries }) => {
    const categories =
      queries?.categories === undefined ? [] : categoriesOf(queries.categories);
    const location = model.route;
    const label =
      location._tag === "Categoria" || location._tag === "Retake"
        ? labelOf(categories, location.params.categoria, model.language)
        : undefined;
    return [
      Head.title(documentTitle(model.language, model.route, label)),
      HtmlHead.lang(model.language),
      HtmlHead.meta({
        name: "theme-color",
        content: themeColor(model.resolved),
      }),
    ];
  },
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
              CustomQuestionsPage(h, {
                key: AppRoute.printPath(current),
                props: { category: current.search.category },
              }),
            Search: (current) =>
              SearchPage(h, {
                key: AppRoute.printPath(current),
                props: { route: current },
              }),
            NotFound: (current) =>
              NotFoundPage(h, { key: AppRoute.printPath(current) }),
          })
        ),
      },
    }),
});

export const App = Component.provide(AppBase, [
  ThemeService.layer,
  RememberCategory.layer,
]);
