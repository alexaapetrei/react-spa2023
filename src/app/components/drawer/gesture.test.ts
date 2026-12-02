import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { HtmlPlay, TestGlobalEvents } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";

import { dragSubscriptions } from "./gesture.ts";

const GestureMessage = UiSchema.TaggedEnum({
  Moved: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  Ended: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
    t: Schema.Number,
  },
  Cancelled: { pointerId: Schema.Number },
});

const stamp = (t: number): string => (t > 0 ? "stamped" : "unstamped");

type GestureMsg = typeof GestureMessage.Type;

const Harness = Html.component({
  name: "GestureHarness",
  model: Schema.String,
  message: GestureMessage,
}).make({
  init: () => "idle",
  update: {
    Moved: (_, { pointerId, x, y, t }) =>
      `move:${pointerId}:${x}:${y}:${stamp(t)}`,
    Ended: (_, { pointerId, x, y, t }) =>
      `end:${pointerId}:${x}:${y}:${stamp(t)}`,
    Cancelled: (_, { pointerId }) => `cancel:${pointerId}`,
  },
  subscriptions: () =>
    dragSubscriptions<GestureMsg>({
      move: ({ pointerId, x, y, t }) =>
        GestureMessage.Moved({ pointerId, x, y, t }),
      end: ({ pointerId, x, y, t }) =>
        GestureMessage.Ended({ pointerId, x, y, t }),
      cancel: (pointerId) => GestureMessage.Cancelled({ pointerId }),
    }),
  view: (h, status) => h.div.class("gesture").children(h.p.children(status)),
});

interface PointerPayload {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
}

const fireWindowPointer = (
  event: "pointermove" | "pointerup" | "pointercancel",
  payload: PointerPayload
) => TestGlobalEvents.fire("window", event, payload);

const layer = Layer.merge(TestHost.layer(), TestGlobalEvents.layer);

it.layer(layer, { buildPerTest: true })("drawer gesture", (test) => {
  test.effect("delivers the pointer id and coordinates on pointermove", () =>
    Effect.gen(function* moves() {
      const play = yield* HtmlPlay.make(Harness, {});

      yield* fireWindowPointer("pointermove", {
        pointerId: 7,
        x: 12,
        y: 34,
      });
      yield* TestHost.settle;

      yield* play
        .expect(Locator.text("move:7:12:34:stamped", { exact: true }))
        .toExist();
    })
  );

  test.effect("calls the end handler on pointerup", () =>
    Effect.gen(function* ends() {
      const play = yield* HtmlPlay.make(Harness, {});

      yield* fireWindowPointer("pointerup", {
        pointerId: 7,
        x: 12,
        y: 34,
      });
      yield* TestHost.settle;

      yield* play
        .expect(Locator.text("end:7:12:34:stamped", { exact: true }))
        .toExist();
    })
  );

  test.effect("calls the cancel handler with the pointer id", () =>
    Effect.gen(function* cancels() {
      const play = yield* HtmlPlay.make(Harness, {});

      yield* fireWindowPointer("pointercancel", {
        pointerId: 9,
        x: 0,
        y: 0,
      });
      yield* TestHost.settle;

      yield* play.expect(Locator.text("cancel:9", { exact: true })).toExist();
    })
  );
});
