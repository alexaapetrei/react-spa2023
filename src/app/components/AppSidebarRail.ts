import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { BookOpen, House, SquarePen } from "@lucide/icons";
import { cn } from "cn";
import { Schema } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { THEMES } from "@/app/services/theme.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Tooltip } from "@/app/ui/tooltip.ts";
import { LANGUAGES } from "@/lib/db/types";

import { RAIL_SECTIONS } from "./sidebar/AppSidebarSections.ts";
import { SidebarUtilities } from "./SidebarUtilities.ts";

const Message = UiSchema.TaggedEnum({
  HoveredSection: { section: Schema.Literals(RAIL_SECTIONS) },
  FocusedSection: { section: Schema.Literals(RAIL_SECTIONS) },
  SelectedSection: { section: Schema.Literals(RAIL_SECTIONS) },
  PickedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  DismissedNavigation: {},
});

const Events = UiSchema.TaggedEnum({
  HoveredSection: { section: Schema.Literals(RAIL_SECTIONS) },
  FocusedSection: { section: Schema.Literals(RAIL_SECTIONS) },
  SelectedSection: { section: Schema.Literals(RAIL_SECTIONS) },
  RequestedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  DismissedNavigation: {},
});

const sections = [
  {
    section: "home",
    label: "common.home",
    icon: House,
    href: AppRoute.Home.href(),
  },
  {
    section: "sets",
    label: "nav.sets",
    icon: BookOpen,
    href: AppRoute.Sets.href(),
  },
  {
    section: "questions",
    label: "nav.myQuestions",
    icon: SquarePen,
    href: AppRoute.CustomQuestions.href(),
  },
] as const;

export const AppSidebarRail = Html.component({
  name: "AppSidebarRail",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    resolvedTheme: Schema.Literals(["light", "dark"]),
    section: Schema.Literals(RAIL_SECTIONS),
    previewing: Schema.Boolean,
    previewSection: Schema.Literals(RAIL_SECTIONS),
  }),
  model: Schema.Struct({}),
  message: Message,
  events: Events,
}).make({
  init: () => ({}),
  update: ($, message) =>
    Message.match(message, {
      HoveredSection: ({ section }) =>
        $.emit(Events.HoveredSection({ section })),
      FocusedSection: ({ section }) =>
        $.emit(Events.FocusedSection({ section })),
      SelectedSection: ({ section }) =>
        $.emit(Events.SelectedSection({ section })),
      PickedLanguage: ({ language }) =>
        $.emit(Events.RequestedLanguage({ language })),
      RequestedTheme: ({ theme }) => $.emit(Events.RequestedTheme({ theme })),
      DismissedNavigation: () => $.emit(Events.DismissedNavigation()),
    }),
  view: (h) => {
    const { language, resolvedTheme, section, previewing, previewSection } =
      h.props;
    return h.nav
      .class(
        "bg-sidebar text-sidebar-foreground sticky top-0 hidden h-svh w-[60px] shrink-0 flex-col border-r md:flex"
      )
      .attr("data-slot", "sidebar-rail")
      .attr("aria-label", translate(language, "nav.railLabel"))
      .children(
        h.a
          .class("flex min-h-12 items-center justify-center")
          .attr("href", AppRoute.Home.href())
          .attr("aria-label", "UrsSur")
          .children(
            h.img.class("size-6").attrs({ src: "/bear2023.svg", alt: "" })
          ),
        h.div.class("flex flex-col items-center gap-1 py-2").children(
          ...sections.map((entry) => {
            const label = translate(language, entry.label);
            const active = section === entry.section;
            return Tooltip(h, { label, side: "right" })
              .key(entry.section)
              .children(
                h.a
                  .class(
                    cn(
                      "flex size-11 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                    )
                  )
                  .attr("href", entry.href)
                  .attr("aria-label", label)
                  .attr("aria-current", active ? "page" : undefined)
                  .attr("aria-controls", "sidebar-panel")
                  .attr(
                    "aria-expanded",
                    entry.section === previewSection && previewing
                      ? "true"
                      : "false"
                  )
                  .attr("data-section", entry.section)
                  .on("pointerenter", ({ pointerType }) =>
                    pointerType === "touch"
                      ? undefined
                      : Message.HoveredSection({ section: entry.section })
                  )
                  .on("focus", ({ focusVisible }) =>
                    focusVisible
                      ? Message.FocusedSection({ section: entry.section })
                      : undefined
                  )
                  .on(
                    "click",
                    Message.SelectedSection({ section: entry.section })
                  )
                  .children(Icon(h, { icon: entry.icon, class: "size-5" }))
              );
          })
        ),
        h.div.class("mt-auto flex flex-col items-center gap-2 py-2").children(
          SidebarUtilities(h, {
            key: "utilities",
            props: { language, resolvedTheme, compact: true },
            onEmit: {
              RequestedLanguage: ({ language: next }) =>
                Message.PickedLanguage({ language: next }),
              RequestedTheme: ({ theme }) => Message.RequestedTheme({ theme }),
              DismissedNavigation: () => Message.DismissedNavigation(),
            },
          })
        )
      );
  },
});
