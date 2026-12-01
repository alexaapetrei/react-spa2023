import { Html } from "@effect/ui/html";
import { Schema } from "effect";

export const NotFoundPage = Html.component({
  name: "NotFoundPage",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1("Pagina nu a fost găsită"),
});
