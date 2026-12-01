import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { ArrowRight } from "@lucide/icons";
import { Effect, Schema } from "effect";

import { Icon } from "../ui/icon.ts";

const Arrow = Html.component({
  name: "Arrow",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Icon(h, { icon: ArrowRight, label: "Next question" }),
});

it.layer(TestHost.layer(), { buildPerTest: true })("Icon", (test) => {
  test.effect("renders icon data as svg elements", () =>
    Effect.gen(function* rendersIcon() {
      const play = yield* HtmlPlay.make(Arrow, {});

      yield* play
        .expect(HtmlLocator.role("img", { name: "Next question" }))
        .toHaveAttribute("viewBox", "0 0 24 24");

      yield* play
        .expect(HtmlLocator.role("img", { name: "Next question" }))
        .toHaveAttribute("stroke", "currentColor");

      yield* play.expect(Locator.attr("d", "M5 12h14")).toExist();
    })
  );
});
