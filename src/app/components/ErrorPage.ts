import { Html } from "@effect/ui/html";
import { cn } from "cn";
import { Schema } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { buttonVariants } from "@/app/ui/button.ts";
import { LANGUAGES } from "@/lib/db/types";

export const ErrorPage = Html.component({
  name: "ErrorPage",
  props: Schema.Struct({ language: Schema.Literals(LANGUAGES) }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div
      .class(
        "flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center"
      )
      .children(
        h.p.class("text-destructive text-7xl font-bold").children("Oops!"),
        h.h1
          .class("text-2xl font-semibold")
          .children(translate(h.props.language, "errorPage.heading")),
        h.p
          .class("text-muted-foreground text-base")
          .children(translate(h.props.language, "errorPage.title")),
        h.a
          .class(cn(buttonVariants({ variant: "default" }), "mt-4"))
          .attr("href", AppRoute.Home.href())
          .children(translate(h.props.language, "common.home"))
      ),
});
