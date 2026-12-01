import { Html } from "@effect/ui/html";
import { Schema } from "effect";

export const CustomQuestionsPage = Html.component({
  name: "CustomQuestionsPage",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1("Întrebări proprii"),
});
