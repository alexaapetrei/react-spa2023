import { Html } from "@effect/ui/html";
import { Schema } from "effect";

export const SearchPage = Html.component({
  name: "SearchPage",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1("Căutare"),
});
