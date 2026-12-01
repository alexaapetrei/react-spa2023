import { Html } from "@effect/ui/html";
import { Schema } from "effect";

export const SetsPage = Html.component({
  name: "SetsPage",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1("Seturi"),
});
