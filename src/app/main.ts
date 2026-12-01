import { Router } from "@effect/ui";
import { DevTools } from "@effect/ui-devtools";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import { Effect, Layer } from "effect";

import { App } from "./App.ts";
import { AppRoute } from "./routes.ts";
import { boot } from "./services/boot.ts";

const container = document.querySelector("#root");
if (container === null) {
  throw new Error("Missing #root element");
}

const Boot = Layer.effectDiscard(boot);

const servedFromEffectEntry = (segment: string): boolean =>
  segment === "effect.html";

const Main = BrowserHost.mount(App, Router.props(AppRoute), container).pipe(
  Layer.provide([
    BrowserRouter.layer({
      routes: AppRoute,
      base: servedFromEffectEntry,
    }),
    Boot,
    import.meta.env.DEV ? DevTools.layer() : Layer.empty,
  ])
);

Layer.launch(Main).pipe(Effect.runFork);
