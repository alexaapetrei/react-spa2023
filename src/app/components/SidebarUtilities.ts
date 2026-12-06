import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ChevronDown, Globe, Moon, Share2, Sun } from "@lucide/icons";
import { cn } from "cn";
import { Schema } from "effect";

import { languageLabels, translate } from "@/app/services/i18n.ts";
import { THEMES } from "@/app/services/theme.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Separator } from "@/app/ui/separator.ts";
import { Tooltip } from "@/app/ui/tooltip.ts";
import { LANGUAGES, isLanguage } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { Modal } from "./Modal.ts";
import { RestartProgress } from "./RestartProgress.ts";
import { Social } from "./Social.ts";

export const SidebarUtilitiesMessage = UiSchema.TaggedEnum({
  PickedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  OpenedShare: {},
  ClosedShare: {},
  Restarted: {},
});

const SidebarUtilitiesEvents = UiSchema.TaggedEnum({
  RequestedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  DismissedNavigation: {},
});

const menuButtonClass =
  "flex h-8 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden transition-[width,height,padding] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 [&_svg]:size-4 [&_svg]:shrink-0";

const themeButtonClass = (selected: boolean) =>
  cn(
    "flex min-h-9 min-w-0 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors",
    selected
      ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white"
      : "text-muted-foreground hover:text-foreground"
  );

const compactThemeButtonClass = (selected: boolean) =>
  cn(
    "flex size-11 items-center justify-center rounded-lg transition-colors",
    selected
      ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white"
      : "text-muted-foreground hover:text-foreground"
  );

const compactControlClass =
  "relative flex size-11 items-center justify-center rounded-md transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50";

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

const LanguageField = (
  h: Html.H<typeof SidebarUtilitiesMessage.Type>,
  options: { readonly language: Language; readonly compact: boolean }
) => {
  const label = translate(options.language, "common.language");

  if (!options.compact) {
    return h.div.class("relative").children(
      Icon(h, {
        icon: Globe,
        class:
          "pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2",
      }),
      h.select
        .class(cn(menuButtonClass, "cursor-pointer appearance-none pr-8 pl-8"))
        .attr("aria-label", label)
        .on("change", ({ value }) =>
          isLanguage(value)
            ? SidebarUtilitiesMessage.PickedLanguage({ language: value })
            : undefined
        )
        .children(...languageOptions(h, options.language)),
      Icon(h, {
        icon: ChevronDown,
        class:
          "pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2",
      })
    );
  }

  return h.div.class("flex justify-center").children(
    Tooltip(h, {
      label: languageLabels[options.language],
      side: "right",
    }).children(
      h.div.class(compactControlClass).children(
        h.select
          .class("absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0")
          .attr("aria-label", label)
          .on("change", ({ value }) =>
            isLanguage(value)
              ? SidebarUtilitiesMessage.PickedLanguage({ language: value })
              : undefined
          )
          .children(...languageOptions(h, options.language)),
        h.span
          .class("pointer-events-none text-xs font-semibold")
          .children(options.language.toUpperCase())
      )
    )
  );
};

const ThemeField = (
  h: Html.H<typeof SidebarUtilitiesMessage.Type>,
  options: {
    readonly language: Language;
    readonly resolvedTheme: "light" | "dark";
    readonly compact: boolean;
  }
) => {
  const fieldset = h.fieldset.attr(
    "aria-label",
    translate(options.language, "nav.theme")
  );

  if (!options.compact) {
    return fieldset
      .class("bg-muted/70 grid min-w-0 grid-cols-2 gap-1 rounded-xl border p-1")
      .children(
        ...themeEntries.map((entry) => {
          const label = translate(options.language, entry.key);
          const selected = options.resolvedTheme === entry.theme;
          return h.button
            .class(themeButtonClass(selected))
            .attr("type", "button")
            .attr("aria-pressed", selected ? "true" : "false")
            .attr("aria-label", label)
            .attr("title", label)
            .on(
              "click",
              SidebarUtilitiesMessage.RequestedTheme({ theme: entry.theme })
            )
            .children(
              Icon(h, { icon: entry.icon, class: "size-4 shrink-0" }),
              h.span.class("truncate").children(label)
            );
        })
      );
  }

  return fieldset.class("flex flex-col items-center gap-1").children(
    ...themeEntries.map((entry) => {
      const label = translate(options.language, entry.key);
      const selected = options.resolvedTheme === entry.theme;
      return Tooltip(h, { label, side: "right" })
        .key(entry.theme)
        .children(
          h.button
            .class(compactThemeButtonClass(selected))
            .attr("type", "button")
            .attr("aria-pressed", selected ? "true" : "false")
            .attr("aria-label", label)
            .on(
              "click",
              SidebarUtilitiesMessage.RequestedTheme({ theme: entry.theme })
            )
            .children(Icon(h, { icon: entry.icon, class: "size-4 shrink-0" }))
        );
    })
  );
};

const ShareField = (
  h: Html.H<typeof SidebarUtilitiesMessage.Type>,
  options: { readonly language: Language; readonly compact: boolean }
) => {
  const label = translate(options.language, "nav.share");
  const button = h.button
    .class(options.compact ? compactControlClass : menuButtonClass)
    .attr("type", "button")
    .attr("aria-label", label)
    .on("click", SidebarUtilitiesMessage.OpenedShare())
    .children(
      Icon(h, { icon: Share2 }),
      options.compact ? undefined : h.span.class("truncate").children(label)
    );

  return options.compact
    ? h.div
        .class("flex justify-center")
        .children(Tooltip(h, { label, side: "right" }).children(button))
    : button;
};

const RestartField = (
  h: Html.H<typeof SidebarUtilitiesMessage.Type>,
  options: { readonly language: Language; readonly compact: boolean }
) => {
  const label = translate(options.language, "common.reset");
  const restart = RestartProgress(h, {
    key: "restart",
    props: { language: options.language, collapsed: options.compact },
    onEmit: {
      Restarted: () => SidebarUtilitiesMessage.Restarted(),
    },
  });

  if (!options.compact) {
    return restart;
  }

  return h.div
    .class("flex justify-center [&_button]:md:min-h-11 [&_button]:md:size-11")
    .children(Tooltip(h, { label, side: "right" }).children(restart));
};

export const SidebarUtilities = Html.component({
  name: "SidebarUtilities",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    resolvedTheme: Schema.Literals(["light", "dark"]),
    compact: Schema.Boolean,
  }),
  model: Schema.Struct({ shareOpen: Schema.Boolean }),
  message: SidebarUtilitiesMessage,
  events: SidebarUtilitiesEvents,
}).make({
  init: () => ({ shareOpen: false }),
  update: ($, message) =>
    SidebarUtilitiesMessage.match(message, {
      PickedLanguage: ({ language }) =>
        $.emit(SidebarUtilitiesEvents.RequestedLanguage({ language })),
      RequestedTheme: ({ theme }) =>
        $.emit(SidebarUtilitiesEvents.RequestedTheme({ theme })),
      OpenedShare: () => $.evolve({ shareOpen: true }),
      ClosedShare: () => $.evolve({ shareOpen: false }),
      Restarted: () => $.emit(SidebarUtilitiesEvents.DismissedNavigation()),
    }),
  view: (h, model) => {
    const { language, resolvedTheme, compact } = h.props;

    return h.div.class("contents").children(
      LanguageField(h, { language, compact }),
      ThemeField(h, { language, resolvedTheme, compact }),
      ShareField(h, { language, compact }),
      Separator(h, { class: "mx-0" }),
      RestartField(h, { language, compact }),
      Modal(h, {
        key: "share",
        props: { open: model.shareOpen },
        onRequestClose: () => SidebarUtilitiesMessage.ClosedShare(),
        title: translate(language, "common.share"),
        description: translate(language, "common.disourage"),
        hideHeader: true,
        wide: true,
        closeLabel: translate(language, "common.cancel"),
        children: Social(h, { language }),
      })
    );
  },
});
