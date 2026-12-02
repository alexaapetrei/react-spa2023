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
import { ThemeService } from "./services/theme.ts";
import { UserData } from "./services/user-data.ts";
import { UserStore } from "./services/user-store.ts";

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => null);
  });
} else if ("serviceWorker" in navigator) {
  void (async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const developmentWorkerUrl = new URL("/sw.js", window.location.href).href;
    const appRegistrations = registrations.filter((registration) =>
      [registration.active, registration.waiting, registration.installing].some(
        (worker) => worker?.scriptURL === developmentWorkerUrl
      )
    );
    if (appRegistrations.length === 0) {
      return;
    }

    await Promise.all(
      appRegistrations.map((registration) => registration.unregister())
    );

    const reloadKey = "dev-service-worker-removed";
    if (
      navigator.serviceWorker.controller?.scriptURL === developmentWorkerUrl &&
      !sessionStorage.getItem(reloadKey)
    ) {
      sessionStorage.setItem(reloadKey, "true");
      window.location.reload();
    }
  })();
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
