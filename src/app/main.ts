import "@/index.css";
import { Query, Router } from "@effect/ui";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import { Effect, Layer } from "effect";

import { StoreRuntime } from "@/lib/db/runtime";

import { App } from "./App.ts";
import { ErrorPage } from "./components/ErrorPage.ts";
import { LoadCategoria } from "./queries/LoadCategoria.ts";
import { AppRoute } from "./routes.ts";
import { boot } from "./services/boot.ts";
import { I18n, currentLanguage } from "./services/i18n.ts";
import { installKeyboardReveal } from "./services/keyboard.ts";
import { RailPreference } from "./services/rail-preference.ts";
import {
  installPreloadErrorHandler,
  startServiceWorker,
} from "./services/service-worker.ts";
import { ThemeService } from "./services/theme.ts";
import { UserData } from "./services/user-data.ts";
import { UserStore } from "./services/user-store.ts";

installPreloadErrorHandler({
  location: window.location,
  storage: sessionStorage,
  target: window,
});

installKeyboardReveal();

if ("serviceWorker" in navigator) {
  const environment = {
    isProduction: import.meta.env.PROD,
    location: window.location,
    serviceWorker: navigator.serviceWorker,
    storage: sessionStorage,
  };
  const start = (): void => {
    void startServiceWorker(environment).catch(() => null);
  };

  if (environment.isProduction) {
    window.addEventListener("load", start, { once: true });
  } else {
    start();
  }
}

const container = document.querySelector("#root");
if (container === null) {
  throw new Error("Missing #root element");
}

const Boot = Layer.effectDiscard(
  boot.pipe(
    Effect.catchTag("BootError", (failure) =>
      Effect.logWarning("Legacy migration failed", failure.reason)
    )
  )
).pipe(Layer.provide(StoreRuntime.layer));

const QueryCache = Query.layer();

const Services = Layer.mergeAll(
  I18n.layer,
  RailPreference.layer,
  ThemeService.layer,
  UserData.layer,
  QueryCache,
  LoadCategoria.layer.pipe(Layer.provide(QueryCache))
).pipe(Layer.provideMerge(UserStore.layer));

const Main = BrowserHost.mount(App, Router.props(AppRoute), container, {
  fallback: (_failure, h) =>
    ErrorPage(h, { props: { language: currentLanguage() } }),
}).pipe(
  Layer.provide(
    Layer.mergeAll(BrowserRouter.layer({ routes: AppRoute }), Boot, Services)
  )
);

Layer.launch(Main).pipe(Effect.runFork);
