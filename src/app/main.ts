import { Query, Router } from "@effect/ui";
import { DevTools } from "@effect/ui-devtools";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import { Effect, Layer } from "effect";

import { App } from "./App.ts";
import { ErrorPage } from "./components/ErrorPage.ts";
import { LoadCategoria } from "./queries/LoadCategoria.ts";
import { AppRoute } from "./routes.ts";
import { boot } from "./services/boot.ts";
import { I18n, currentLanguage } from "./services/i18n.ts";
import { ThemeService } from "./services/theme.ts";
import { UserData } from "./services/user-data.ts";

const container = document.querySelector("#root");
if (container === null) {
  throw new Error("Missing #root element");
}

const Boot = Layer.effectDiscard(boot);

const servedFromEffectEntry = (segment: string): boolean =>
  segment === "effect.html";

const QueryCache = Query.layer();

const Services = Layer.mergeAll(
  I18n.layer,
  ThemeService.layer,
  UserData.layer,
  QueryCache,
  LoadCategoria.layer.pipe(Layer.provide(QueryCache))
);

const Main = BrowserHost.mount(App, Router.props(AppRoute), container, {
  fallback: (_failure, h) =>
    ErrorPage(h, { props: { language: currentLanguage() } }),
}).pipe(
  Layer.provide(
    Layer.mergeAll(
      BrowserRouter.layer({
        routes: AppRoute,
        base: servedFromEffectEntry,
      }),
      Boot,
      Services,
      import.meta.env.DEV ? DevTools.layer() : Layer.empty
    )
  )
);

Layer.launch(Main).pipe(Effect.runFork);
