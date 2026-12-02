import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Story } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

const CounterMessage = UiSchema.TaggedEnum({
  ClickedAdd: { amount: Schema.Number },
  ClickedReset: {},
});

const Counter = Html.component({
  name: "Counter",
  model: Schema.Struct({ count: Schema.Number }),
  message: CounterMessage,
}).make({
  init: () => ({ count: 0 }),
  update: {
    ClickedAdd: ($, { amount }) =>
      $.evolve({ count: (count) => count + amount }),
    ClickedReset: ($) => $.evolve({ count: 0 }),
  },
  view: (h, model) => h.p.children(String(model.count)),
});

it.effect("sends messages straight to update", () =>
  Effect.gen(function* sendsMessages() {
    const story = yield* Story.make(Counter, {});

    story
      .send(CounterMessage.ClickedAdd({ amount: 2 }))
      .send(CounterMessage.ClickedAdd({ amount: 3 }));

    assert.strictEqual(story.model.count, 5);

    story.send(CounterMessage.ClickedReset());

    assert.strictEqual(story.model.count, 0);
  })
);
