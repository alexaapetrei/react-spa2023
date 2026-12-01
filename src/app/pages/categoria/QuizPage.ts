import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import { QuestionLocation } from "@/app/routes.ts";

export const QuizPage = Html.component({
  name: "QuizPage",
  props: Schema.Struct({ location: QuestionLocation }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1(`Categoria · ${h.props.location._tag}`),
});
