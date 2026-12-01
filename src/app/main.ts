import { UiSchema } from "@effect/ui";
import { DevTools } from "@effect/ui-devtools";
import { Button } from "@effect/ui-kit";
import { BrowserHost, Html } from "@effect/ui/html";
import { Effect, Layer, Schema } from "effect";

const CounterMessage = UiSchema.TaggedEnum({
  ClickedAdd: { amount: Schema.Number },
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
  },
  view: (h, model) =>
    h.div.class("p-8 flex flex-col gap-4").children(
      h.p.class("text-2xl font-black").children(String(model.count)),
      Button(h, {
        onPress: CounterMessage.ClickedAdd({ amount: 1 }),
      }).children("+1")
    ),
});

const container = document.querySelector("#root");
if (container === null) {
  throw new Error("Missing #root element");
}

const Main = BrowserHost.mount(Counter, {}, container).pipe(
  Layer.provide(import.meta.env.DEV ? DevTools.layer() : Layer.empty)
);

Layer.launch(Main).pipe(Effect.runFork);
