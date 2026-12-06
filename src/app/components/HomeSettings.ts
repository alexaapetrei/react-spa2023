import { Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ChevronDown, Globe, Moon, Sun } from "@lucide/icons";
import { cn } from "cn";
import { Schema, Stream } from "effect";

import { ZipPanel } from "@/app/pages/custom-questions/ZipPanel.ts";
import {
  I18n,
  currentLanguage,
  languageLabels,
  translate,
} from "@/app/services/i18n.ts";
import {
  THEMES,
  ThemeService,
  currentResolvedTheme,
} from "@/app/services/theme.ts";
import { Card, CardContent, CardHeader, CardTitle } from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES, isLanguage } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { ChangeLanguage } from "./ChangeLanguage.ts";
import { ChangeTheme } from "./ChangeTheme.ts";
import { RestartProgress } from "./RestartProgress.ts";
import { ShareLinks } from "./ShareLinks.ts";

const HomeSettingsMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedResolved: { resolved: Schema.Literals(["light", "dark"]) },
  PickedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  Restarted: {},
});

const cardClass = "justify-between";

const selectClass =
  "border-input bg-background flex h-9 w-full cursor-pointer appearance-none rounded-md border pr-8 pl-8 text-sm outline-hidden focus-visible:ring-2";

const themeButtonClass = (selected: boolean) =>
  cn(
    "flex min-h-9 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors",
    selected
      ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white"
      : "text-muted-foreground hover:text-foreground"
  );

const themeEntries = [
  { theme: "light", icon: Sun, key: "nav.light" },
  { theme: "dark", icon: Moon, key: "nav.dark" },
] as const;

const languageOptions = <Msg>(h: Html.H<Msg>, language: Language) =>
  LANGUAGES.map((code: Language) =>
    h.option
      .key(code)
      .attr("value", code)
      .attr("selected", code === language ? "" : undefined)
      .children(languageLabels[code])
  );

const LanguageControl = (
  h: Html.H<typeof HomeSettingsMessage.Type>,
  options: { readonly language: Language }
) => {
  const label = translate(options.language, "common.language");

  return h.div.class("relative w-full").children(
    Icon(h, {
      icon: Globe,
      class:
        "pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2",
    }),
    h.select
      .class(selectClass)
      .attr("aria-label", label)
      .on("change", ({ value }) =>
        isLanguage(value)
          ? HomeSettingsMessage.PickedLanguage({ language: value })
          : undefined
      )
      .children(...languageOptions(h, options.language)),
    Icon(h, {
      icon: ChevronDown,
      class:
        "pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2",
    })
  );
};

const ThemeControl = (
  h: Html.H<typeof HomeSettingsMessage.Type>,
  options: {
    readonly language: Language;
    readonly resolvedTheme: "light" | "dark";
  }
) =>
  h.fieldset
    .attr("aria-label", translate(options.language, "nav.theme"))
    .class("bg-muted/70 grid min-w-0 grid-cols-2 gap-1 rounded-xl border p-1")
    .children(
      ...themeEntries.map((entry) => {
        const label = translate(options.language, entry.key);
        const selected = options.resolvedTheme === entry.theme;
        return h.button
          .class(themeButtonClass(selected))
          .attr("type", "button")
          .attr("data-slot", "theme-option")
          .attr("data-theme", entry.theme)
          .attr("aria-pressed", selected ? "true" : "false")
          .attr("aria-label", label)
          .attr("title", label)
          .on(
            "click",
            HomeSettingsMessage.RequestedTheme({ theme: entry.theme })
          )
          .children(
            Icon(h, { icon: entry.icon, class: "size-4 shrink-0" }),
            h.span.class("truncate").children(label)
          );
      })
    );

const HomeSettingsBase = Html.component({
  name: "HomeSettings",
  props: Schema.Struct({}),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    resolved: Schema.Literals(["light", "dark"]),
  }),
  message: HomeSettingsMessage,
}).make({
  init: () => ({
    language: currentLanguage(),
    resolved: currentResolvedTheme(),
  }),
  update: ($, message) =>
    HomeSettingsMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedResolved: ({ resolved }) => $.evolve({ resolved }),
      PickedLanguage: ({ language }) =>
        $.evolve({ language }).run(ChangeLanguage.make({ language })),
      RequestedTheme: ({ theme }) => $.run(ChangeTheme.make({ theme })),
      Restarted: () => $.model,
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          HomeSettingsMessage.ChangedLanguage({ language })
        )
      )
    ),
    Subscription.make(
      "resolvedTheme",
      Stream.fromEffect(ThemeService).pipe(
        Stream.flatMap((service) => service.resolved),
        Stream.map((resolved) =>
          HomeSettingsMessage.ChangedResolved({ resolved })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language, resolved } = model;

    return h.div.class("contents").children(
      h.div.class("grid gap-4 sm:grid-cols-2").children(
        Card(h, { class: cardClass }).children(
          CardHeader(h).children(
            CardTitle(h).children(translate(language, "common.language"))
          ),
          CardContent(h).children(LanguageControl(h, { language }))
        ),
        Card(h, { class: cardClass }).children(
          CardHeader(h).children(
            CardTitle(h).children(translate(language, "nav.theme"))
          ),
          CardContent(h).children(
            ThemeControl(h, { language, resolvedTheme: resolved })
          )
        ),
        Card(h, { class: `sm:col-span-2 ${cardClass}` }).children(
          CardHeader(h).children(
            CardTitle(h).children(translate(language, "nav.share"))
          ),
          CardContent(h).children(ShareLinks(h, { language }))
        ),
        Card(h, { class: cardClass }).children(
          CardHeader(h).children(
            CardTitle(h).children(translate(language, "custom.importExport"))
          ),
          CardContent(h).children(ZipPanel(h, { key: "zip" }))
        ),
        Card(h, { class: cardClass }).children(
          CardHeader(h).children(
            CardTitle(h).children(translate(language, "home.resetTitle"))
          ),
          CardContent(h).children(
            RestartProgress(h, {
              key: "restart",
              props: { language },
              onEmit: {
                Restarted: () => HomeSettingsMessage.Restarted(),
              },
            })
          )
        )
      )
    );
  },
});

export const HomeSettings = Component.provide(HomeSettingsBase, [
  ChangeLanguage.layer,
  ChangeTheme.layer,
]);
