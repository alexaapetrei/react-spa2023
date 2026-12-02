import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import { QuestionRun } from "@/app/components/QuestionRun.ts";
import { QuestionLocation } from "@/app/routes.ts";

export const RetakePage = Html.component({
  name: "RetakePage",
  props: Schema.Struct({ location: QuestionLocation }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    QuestionRun(h, {
      key: "question-run",
      props: { kind: "retake", location: h.props.location },
    }),
});
