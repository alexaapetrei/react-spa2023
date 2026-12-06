import { Query, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { afterEach, beforeEach, describe, vi } from "vite-plus/test";

import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, createI18n } from "@/app/services/i18n.ts";
import {
  RailPreference,
  createRailPreference,
} from "@/app/services/rail-preference.ts";
import { ThemeService, createTheme } from "@/app/services/theme.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { createUserStore } from "@/lib/db/store.ts";
import type { Catego } from "@/lib/quiz-types";

import { App } from "../App.ts";

const emptyCategoria: Catego = {};

const makeLayer = (url = "/") => {
  const store = createUserStore();
  return Layer.mergeAll(
    I18n.layerFor(createI18n()),
    RailPreference.layerFor(createRailPreference()),
    ThemeService.layerFor(createTheme()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer(),
    LoadCategoria.toLayer(() => Effect.succeed(emptyCategoria)),
    Router.memory({ routes: AppRoute, url })
  ).pipe(Layer.provideMerge(TestHost.layer()));
};

const props = { route: AppRoute.Home() };

const touch = (x: number, y: number) => ({
  button: 0,
  pointerId: 1,
  pointerType: "touch",
  x,
  y,
});

const inset = Locator.attr("data-slot", "sidebar-inset");
const rail = () => Locator.attr("data-slot", "sidebar-rail");

const openLeft = Locator.attr("data-drawer", "left");
const openRight = Locator.attr("data-drawer", "right");
const closed = Locator.attr("data-drawer", "closed");

const shifted = (px: string): Locator.Locator =>
  Locator.attr("style", new RegExp(`--drawer-x:${px}`, "u"));

const defineMatchMedia = (mobile: boolean): void => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: mobile ? query.includes("767") : query.includes("1200"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
};

describe("App shell", () => {
  beforeEach(() => {
    localStorage.clear();
    defineMatchMedia(false);
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "vibrate");
    vi.restoreAllMocks();
  });

  it.effect("switches the theme and the language from the left rail", () =>
    Effect.gen(function* changesPreferences() {
      const play = yield* HtmlPlay.make(App, props);

      yield* play
        .expect(HtmlLocator.role("heading", { name: "acasă" }))
        .toExist();

      yield* play.click(
        Locator.inside(
          rail(),
          HtmlLocator.role("button", { name: "Întunecat" })
        )
      );
      assert.isTrue(document.documentElement.classList.contains("dark"));

      yield* play.change(
        Locator.inside(rail(), HtmlLocator.role("combobox")),
        "en"
      );

      yield* play
        .expect(HtmlLocator.role("heading", { name: "home" }))
        .toExist();
      yield* play.expect(Locator.text("Driving theory tests")).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("keys the document title by the language", () =>
    Effect.gen(function* titlesThePage() {
      const play = yield* HtmlPlay.make(App, { route: AppRoute.Sets() });

      assert.strictEqual(play.root.head().title, "Seturi · UrsSur");

      yield* play.change(
        Locator.inside(rail(), HtmlLocator.role("combobox")),
        "en"
      );
      assert.strictEqual(play.root.head().title, "Sets · UrsSur");

      yield* play.change(
        Locator.inside(rail(), HtmlLocator.role("combobox")),
        "ro"
      );
      assert.strictEqual(play.root.head().title, "Seturi · UrsSur");
    }).pipe(Effect.scoped, Effect.provide(makeLayer("/sets")))
  );

  it.effect("toggles the pinned panel from the keyboard on a wide screen", () =>
    Effect.gen(function* togglesPin() {
      const play = yield* HtmlPlay.make(App, props);
      const panel = Locator.attr("data-slot", "sidebar-panel");

      yield* play.expect(panel).toBeAbsent();

      yield* play.press("b", { ctrl: true });

      yield* play.expect(panel).toHaveAttribute("data-mode", "pinned");
      assert.strictEqual(localStorage.getItem("sidebar-panel-pinned"), "true");

      yield* play.press("b", { ctrl: true });

      yield* play.expect(panel).toBeAbsent();
      assert.strictEqual(localStorage.getItem("sidebar-panel-pinned"), "false");
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("opens the drawer from the header button on a phone", () =>
    Effect.gen(function* opensFromHeader() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.click(HtmlLocator.role("button", { name: "Meniu" }));

      yield* play.expect(openLeft).toExist();
      yield* play.expect(shifted("288px")).toExist();

      yield* play.click(Locator.attr("data-slot", "sidebar-overlay"));

      yield* play.expect(openLeft).toBeAbsent();
      yield* play.expect(shifted("0px")).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("opens the left rail when a touch drag crosses the midpoint", () =>
    Effect.gen(function* opensRail() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.fire(inset, "pointerdown", touch(10, 200));
      yield* play.fire(inset, "pointermove", touch(250, 206));
      yield* play.fire(inset, "pointerup", touch(250, 206));

      yield* play.expect(openLeft).toExist();
      yield* play.expect(shifted("288px")).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("leaves the rail closed when a drag starts inside a dialog", () =>
    Effect.gen(function* ignoresDialogDrag() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);
      const dialog = document.createElement("div");
      dialog.dataset.dialogPortal = "";
      Object.defineProperty(document, "elementFromPoint", {
        configurable: true,
        value: () => dialog,
      });

      try {
        yield* play.fire(inset, "pointerdown", touch(10, 200));
        yield* play.expectIgnored();
        yield* play.fire(inset, "pointermove", touch(260, 206));
        yield* play.expectIgnored();
        yield* play.fire(inset, "pointerup", touch(260, 206));
        yield* play.expectIgnored();

        yield* play.expect(closed).toExist();
      } finally {
        Reflect.deleteProperty(document, "elementFromPoint");
      }
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("reveals the rail while the drag is still in progress", () =>
    Effect.gen(function* revealsDuringDrag() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.fire(inset, "pointerdown", touch(10, 200));
      yield* play.fire(inset, "pointermove", touch(140, 204));

      yield* play
        .expect(Locator.attr("data-side", "left"))
        .toHaveAttribute("data-mobile-open", "true");
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("dims the page while the drag is still in progress", () =>
    Effect.gen(function* dimsDuringDrag() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.fire(inset, "pointerdown", touch(10, 200));
      yield* play.fire(inset, "pointermove", touch(140, 204));

      yield* play
        .expect(Locator.attr("data-slot", "sidebar-overlay"))
        .toHaveStyle({ opacity: /^0\.\d+$/u });
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("inerts the content and closes on a tap once open", () =>
    Effect.gen(function* inertsAndDismisses() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.fire(inset, "pointerdown", touch(10, 200));
      yield* play.fire(inset, "pointermove", touch(250, 206));
      yield* play.fire(inset, "pointerup", touch(250, 206));

      yield* play.expect(inset).toHaveAttribute("inert", "");

      const overlay = Locator.attr("data-slot", "sidebar-overlay");
      yield* play.expect(overlay).toExist();

      yield* play.click(overlay);

      yield* play.expect(closed).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("keeps the rail open when the touch on it scrolls instead", () =>
    Effect.gen(function* ignoresVerticalTouch() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.fire(inset, "pointerdown", touch(10, 200));
      yield* play.fire(inset, "pointermove", touch(250, 206));
      yield* play.fire(inset, "pointerup", touch(250, 206));

      const overlay = Locator.attr("data-slot", "sidebar-overlay");
      yield* play.fire(overlay, "pointerdown", touch(320, 300));
      yield* play.fire(overlay, "pointermove", touch(322, 420));
      yield* play.fire(overlay, "pointerup", touch(322, 420));
      yield* play.expect(inset).toHaveAttribute("inert", "");

      yield* play.expect(openLeft).toExist();
      yield* play.expect(shifted("288px")).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("buzzes when the drawer opens", () =>
    Effect.gen(function* buzzesOnOpen() {
      defineMatchMedia(true);
      const vibrate = vi.fn<(pattern: number | number[]) => boolean>(
        () => true
      );
      Object.defineProperty(navigator, "vibrate", {
        configurable: true,
        writable: true,
        value: vibrate,
      });

      const play = yield* HtmlPlay.make(App, props);

      yield* play.click(HtmlLocator.role("button", { name: "Meniu" }));

      assert.isTrue(vibrate.mock.calls.length > 0);
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("keeps the rail open when a tap lands on the panel", () =>
    Effect.gen(function* keepsPanelOpen() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.click(HtmlLocator.role("button", { name: "Meniu" }));
      yield* play.expect(openLeft).toExist();

      const left = Locator.attr("data-side", "left");
      yield* play.expect(left).toHaveAttribute("data-mobile-open", "true");

      yield* play.fire(left, "pointerdown", touch(120, 620));
      yield* play.fire(inset, "pointerup", touch(120, 620));

      yield* play.expect(openLeft).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("drives the right rail with the same gesture", () =>
    Effect.gen(function* drivesRightRail() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, {
        route: AppRoute.Categoria({ params: { categoria: "a", nr: "0" } }),
      });
      yield* play.fire(inset, "pointerdown", touch(380, 200));
      yield* play.fire(inset, "pointermove", touch(220, 204));
      yield* play.fire(inset, "pointermove", touch(110, 204));
      yield* play.fire(inset, "pointerup", touch(110, 204));

      yield* play.expect(openRight).toExist();
      yield* play.expect(shifted("-288px")).toExist();

      yield* play.fire(inset, "pointerdown", touch(120, 200));
      yield* play.fire(inset, "pointermove", touch(320, 204));
      yield* play.fire(inset, "pointerup", touch(320, 204));

      yield* play.expect(openRight).toBeAbsent();
      yield* play.expect(closed).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer("/categoria/a/0")))
  );

  it.effect("leaves the rail closed when the drag is short", () =>
    Effect.gen(function* staysClosed() {
      defineMatchMedia(true);

      const play = yield* HtmlPlay.make(App, props);

      yield* play.fire(inset, "pointerdown", touch(10, 200));
      yield* play.fire(inset, "pointermove", touch(80, 204));
      yield* play.fire(inset, "pointerup", touch(80, 204));

      yield* play.expect(closed).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );

  it.effect("ignores a mouse drag", () =>
    Effect.gen(function* ignoresMouse() {
      const play = yield* HtmlPlay.make(App, props);

      yield* play.fire(inset, "pointerdown", {
        ...touch(10, 200),
        pointerType: "mouse",
      });
      yield* play.expectIgnored();
      yield* play.fire(inset, "pointermove", touch(250, 206));
      yield* play.expectIgnored();
      yield* play.fire(inset, "pointerup", touch(250, 206));
      yield* play.expectIgnored();

      yield* play.expect(closed).toExist();
    }).pipe(Effect.scoped, Effect.provide(makeLayer()))
  );
});
