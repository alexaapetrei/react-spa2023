import { Html } from "@effect/ui/html";
import { cn } from "cn";
import { Schema } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { buttonVariants } from "@/app/ui/button.ts";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { categoryLabel } from "@/lib/categories";
import { LANGUAGES } from "@/lib/db/types";

export const QuizComplete = Html.component({
  name: "QuizComplete",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    categoria: Schema.String,
  }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div.class("animate-in fade-in zoom-in duration-300").children(
      Card(h, { class: "mx-auto max-w-md" }).children(
        CardHeader(h).children(
          CardTitle(h).children(translate(h.props.language, "test.done")),
          CardDescription(h).children(
            translate(h.props.language, "test.congrats")
          )
        ),
        CardFooter(h).children(
          h.a
            .class(cn(buttonVariants({ variant: "outline" }), "w-full"))
            .attr("href", AppRoute.Sets.href())
            .children(
              `${categoryLabel(h.props.categoria)} · ${translate(
                h.props.language,
                "nav.sets"
              )}`
            )
        )
      )
    ),
});
