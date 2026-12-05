import { Story } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Arbitrary, Effect, Schema } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";

import { AppShell, AppShellMessage } from "./AppShell.ts";
import { mobilePanelWidth } from "./swipe.ts";

type ShellModel = Story.Steps<typeof AppShell>["model"];
type ShellMessage = typeof AppShellMessage.Type;

const width = 288;

const props = {
  route: AppRoute.Categoria({ params: { categoria: "a", nr: "0" } }),
};

const defineMatchMedia = (mobile: boolean): void => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: mobile && query.includes("767"),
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

const pressed = (x: number, t: number, pointerId = 1): ShellMessage =>
  AppShellMessage.PressedSwipe({
    pointerId,
    x,
    y: 200,
    pointerType: "touch",
    t,
  });

const pressedOnPanel = (x: number, t: number, pointerId = 1): ShellMessage =>
  AppShellMessage.PressedSwipeOnPanel({
    side: "left",
    pointerId,
    x,
    y: 200,
    t,
  });

const moved = (x: number, t: number, pointerId = 1): ShellMessage =>
  AppShellMessage.MovedSwipe({ pointerId, x, y: 200, t });

const ended = (x: number, t: number, pointerId = 1): ShellMessage =>
  AppShellMessage.EndedSwipe({ pointerId, x, y: 200, t });

const cancelled = (pointerId = 1): ShellMessage =>
  AppShellMessage.CancelledSwipe({ pointerId });

const settled = (t: number): ShellMessage =>
  AppShellMessage.SettledSwipe({ t });

const openLeftRail = (s: Story.Steps<typeof AppShell>) =>
  s
    .send(pressed(10, 0))
    .send(moved(200, 1000))
    .send(ended(200, 1000))
    .send(settled(1400));

const gestureTags = [
  "pressed",
  "moved",
  "ended",
  "cancelled",
  "pressedOnPanel",
  "settled",
] as const;

const gestureOf = {
  cancelled: (pointer: number) => cancelled(pointer),
  ended: (pointer: number, x: number, y: number, t: number) =>
    AppShellMessage.EndedSwipe({ pointerId: pointer, x, y, t }),
  moved: (pointer: number, x: number, y: number, t: number) =>
    AppShellMessage.MovedSwipe({ pointerId: pointer, x, y, t }),
  pressed: (pointer: number, x: number, y: number, t: number) =>
    AppShellMessage.PressedSwipe({
      pointerId: pointer,
      x,
      y,
      pointerType: "touch",
      t,
    }),
  pressedOnPanel: (pointer: number, x: number, y: number, t: number) =>
    AppShellMessage.PressedSwipeOnPanel({
      side: pointer % 2 === 0 ? "right" : "left",
      pointerId: pointer,
      x,
      y,
      t,
    }),
  settled: (_pointer: number, _x: number, _y: number, t: number) => settled(t),
} satisfies Record<
  (typeof gestureTags)[number],
  (pointer: number, x: number, y: number, t: number) => ShellMessage
>;

const messageFor = (
  tag: (typeof gestureTags)[number],
  pointer: number,
  x: number,
  y: number,
  t: number
): ShellMessage => gestureOf[tag](pointer, x, y, t);

const generatedMessages = (
  model: ShellModel
): Arbitrary.Arbitrary<ShellMessage> =>
  Arbitrary.flatMap(
    Arbitrary.all({
      tag: Arbitrary.schema(Schema.Literals(gestureTags)),
      samePointer: Arbitrary.schema(Schema.Boolean),
      x: Arbitrary.schema(Schema.Int),
      y: Arbitrary.schema(Schema.Int),
      t: Arbitrary.schema(Schema.Int),
    }),
    ({ tag, samePointer, x, y, t }) => {
      const dragging = model.drag?.pointerId ?? 1;
      const pointerId = samePointer ? dragging : dragging + 1;
      return Arbitrary.Constant(messageFor(tag, pointerId, x, y, t));
    }
  );

const pointerOf = (message: ShellMessage): number | undefined =>
  "pointerId" in message ? message.pointerId : undefined;

const invariant = (model: ShellModel): void => {
  const { swipe, drag, leftMobileOpen, rightMobileOpen } = model;
  const panelWidth = mobilePanelWidth();
  if (
    swipe !== null &&
    !(
      Number.isFinite(swipe.progress) &&
      swipe.progress >= 0 &&
      swipe.progress <= panelWidth
    )
  ) {
    throw new Error(
      `swipe progress ${swipe.progress} is outside 0..${panelWidth}`
    );
  }
  if (
    swipe?.settling === true &&
    swipe.progress !== 0 &&
    swipe.progress !== panelWidth
  ) {
    throw new Error(
      `settling swipe has no target: progress ${swipe.progress} of ${panelWidth}`
    );
  }
  if (
    !leftMobileOpen &&
    !rightMobileOpen &&
    drag === null &&
    swipe !== null &&
    swipe.progress > 0
  ) {
    throw new Error(`closed drawer reports progress ${swipe.progress}`);
  }
};

const transition = ({
  before,
  after,
  message,
}: Story.Transition<ShellModel, ShellMessage>): void => {
  const pointerId = pointerOf(message);
  if (pointerId === undefined || before.drag === null) {
    return;
  }
  if (before.drag.pointerId !== pointerId) {
    assert.deepStrictEqual(
      after,
      before,
      `${message._tag} from pointer ${pointerId} touched the drag of pointer ${before.drag.pointerId}`
    );
    return;
  }
  if (after.drag !== null) {
    assert.strictEqual(
      after.drag.pointerId,
      pointerId,
      `${message._tag} left the drag owned by another pointer`
    );
  }
};

describe("AppShell drawer", () => {
  beforeEach(() => {
    defineMatchMedia(true);
  });

  it("measures its panel", () => {
    assert.strictEqual(mobilePanelWidth(), width);
  });

  it.effect("opens the left rail past the midpoint", () =>
    Effect.gen(function* opensPastTheMidpoint() {
      const s = yield* Story.make(AppShell, props);
      s.keepPending("categories");
      s.keepPending("categoryCounts");

      s.send(pressed(10, 0));
      assert.strictEqual(s.model.drag?.pointerId, 1);
      assert.strictEqual(s.model.swipe, null);

      s.send(moved(170, 1000));
      assert.strictEqual(s.model.swipe?.side, "left");
      assert.strictEqual(s.model.swipe?.progress, 160);
      assert.strictEqual(s.model.drag?.side, "left");

      s.send(ended(170, 1000));
      assert.strictEqual(s.model.drag, null);
      assert.isTrue(s.model.leftMobileOpen);
      assert.isTrue(s.model.swipe?.settling);
      assert.strictEqual(s.model.swipe?.progress, width);

      s.send(settled(1400));
      assert.strictEqual(s.model.swipe, null);
      assert.isTrue(s.model.leftMobileOpen);
    })
  );

  it.effect("closes the left rail from the panel", () =>
    Effect.gen(function* closesFromThePanel() {
      const s = yield* Story.make(AppShell, props);
      s.keepPending("categories");
      s.keepPending("categoryCounts");

      openLeftRail(s);
      assert.strictEqual(s.model.swipe, null);
      assert.isTrue(s.model.leftMobileOpen);

      s.send(pressedOnPanel(280, 2000, 2));
      assert.strictEqual(s.model.swipe?.progress, width);
      assert.isTrue(s.model.drag?.closing);
      assert.isTrue(s.model.drag?.fromPanel);

      s.send(moved(100, 2500, 2));
      assert.strictEqual(s.model.swipe?.progress, 108);

      s.send(ended(100, 2500, 2));
      assert.isFalse(s.model.leftMobileOpen);
      assert.isTrue(s.model.swipe?.settling);
      assert.strictEqual(s.model.swipe?.progress, 0);

      s.send(settled(3000));
      assert.strictEqual(s.model.swipe, null);
      assert.isFalse(s.model.leftMobileOpen);
    })
  );

  it.effect("commits a flick below the midpoint", () =>
    Effect.gen(function* commitsAFlick() {
      const s = yield* Story.make(AppShell, props);
      s.keepPending("categories");
      s.keepPending("categoryCounts");

      s.send(pressed(10, 0));
      s.send(moved(70, 40));
      assert.strictEqual(s.model.swipe?.progress, 60);

      s.send(ended(70, 45));
      assert.isTrue(s.model.leftMobileOpen);
      assert.strictEqual(s.model.swipe?.progress, width);
      assert.strictEqual(s.model.swipe?.settleMs, 120);
    })
  );

  it.effect("reverts a slow release below the midpoint", () =>
    Effect.gen(function* revertsASlowRelease() {
      const s = yield* Story.make(AppShell, props);
      s.keepPending("categories");
      s.keepPending("categoryCounts");

      s.send(pressed(10, 0));
      s.send(moved(70, 400));
      s.send(ended(70, 900));

      assert.isFalse(s.model.leftMobileOpen);
      assert.isTrue(s.model.swipe?.settling);
      assert.strictEqual(s.model.swipe?.progress, 0);
      assert.strictEqual(s.model.drag, null);

      s.send(settled(1000));
      assert.isTrue(s.model.swipe?.settling);

      s.send(settled(1220));
      assert.strictEqual(s.model.swipe, null);
      assert.isFalse(s.model.leftMobileOpen);
    })
  );

  it.effect("drops the drag when its pointer is cancelled", () =>
    Effect.gen(function* cancelsThePointer() {
      const s = yield* Story.make(AppShell, props);
      s.keepPending("categories");
      s.keepPending("categoryCounts");

      s.send(pressed(10, 0));
      s.send(moved(170, 500));
      assert.strictEqual(s.model.swipe?.progress, 160);

      s.send(cancelled(1));
      assert.strictEqual(s.model.drag, null);
      assert.strictEqual(s.model.swipe, null);
    })
  );

  it.effect("ignores a second pointer", () =>
    Effect.gen(function* ignoresASecondPointer() {
      const s = yield* Story.make(AppShell, props);
      s.keepPending("categories");
      s.keepPending("categoryCounts");

      s.send(pressed(10, 0, 1));
      const { drag } = s.model;
      assert.strictEqual(drag?.pointerId, 1);
      assert.strictEqual(drag?.samples.length, 1);

      s.send(moved(170, 500, 2));
      assert.strictEqual(s.model.drag, drag);

      s.send(ended(170, 500, 2));
      assert.strictEqual(s.model.drag, drag);

      s.send(pressed(300, 600, 2));
      assert.strictEqual(s.model.drag, drag);

      s.send(pressedOnPanel(280, 600, 2));
      assert.strictEqual(s.model.drag, drag);

      s.send(cancelled(2));
      assert.strictEqual(s.model.drag, drag);
      assert.strictEqual(s.model.swipe, null);

      s.send(moved(170, 700, 1));
      assert.strictEqual(s.model.swipe?.progress, 160);
    })
  );

  it.effect(
    "holds its invariants over generated gestures",
    () =>
      Story.check(AppShell, props, {
        messages: generatedMessages,
        transition,
        invariant: (current) => {
          invariant(current.model);
        },
        runs: 100,
        size: 400,
        seed: 0,
      }),
    20_000
  );
});
