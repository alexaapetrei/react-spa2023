import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import { QuestionLocation } from "@/app/routes.ts";

export const RetakePage = Html.component({
  name: "RetakePage",
  props: Schema.Struct({ location: QuestionLocation }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1(`Recapitulare · ${h.props.location._tag}`),
});
