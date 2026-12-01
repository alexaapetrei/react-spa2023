import { Html } from "@effect/ui/html";
import { Schema } from "effect";

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1("Acasă"),
});
