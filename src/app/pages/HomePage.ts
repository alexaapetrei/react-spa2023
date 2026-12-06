import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ArrowRight } from "@lucide/icons";
import { Schema, Stream } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { Button } from "@/app/ui/button.ts";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";

import { HomeSettings } from "../components/HomeSettings.ts";

const HomePageMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
});

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Struct({ language: Schema.Literals(LANGUAGES) }),
  message: HomePageMessage,
}).make({
  init: () => ({ language: currentLanguage() }),
  update: ($, message) =>
    HomePageMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) => HomePageMessage.ChangedLanguage({ language }))
      )
    ),
  ],
  view: (h, model) =>
    h.div
      .class("mx-auto flex w-full max-w-2xl flex-col gap-6")
      .children(
        Card(h).children(
          CardHeader(h).children(
            CardTitle(h).children(translate(model.language, "home.welcome")),
            CardDescription(h).children(translate(model.language, "home.intro"))
          ),
          CardContent(h).children(
            h.p
              .class("text-sm leading-relaxed font-medium")
              .children(translate(model.language, "home.wish")),
            h.p
              .class("text-muted-foreground mt-2 text-xs")
              .children(translate(model.language, "home.languages"))
          ),
          CardFooter(h).children(
            h.a
              .attr("href", AppRoute.Sets.href())
              .children(
                Button(h).children(
                  translate(model.language, "nav.sets"),
                  Icon(h, { icon: ArrowRight, class: "ml-2 size-4" })
                )
              )
          )
        ),
        HomeSettings(h, { key: "settings" })
      ),
});
