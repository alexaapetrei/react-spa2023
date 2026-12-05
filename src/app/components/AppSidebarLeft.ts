import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import {
  BookOpen,
  ChevronDown,
  Globe,
  House,
  Moon,
  Share2,
  SquarePen,
  Sun,
} from "@lucide/icons";
import { cn } from "cn";
import { Schema } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { languageLabels, translate } from "@/app/services/i18n.ts";
import { THEMES } from "@/app/services/theme.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Separator } from "@/app/ui/separator.ts";
import { LANGUAGES, isLanguage } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { Modal } from "./Modal.ts";
import { RestartProgress } from "./RestartProgress.ts";
import { Social } from "./Social.ts";

const AppSidebarLeftMessage = UiSchema.TaggedEnum({
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  PickedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  ClickedNavigation: {},
  OpenedShare: {},
  ClosedShare: {},
  RequestedToggleSidebar: {},
});

const AppSidebarLeftEvents = UiSchema.TaggedEnum({
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  RequestedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  DismissedNavigation: {},
  RequestedToggleSidebar: {},
});

const menuButtonClass =
  "flex h-8 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden transition-[width,height,padding] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 [&_svg]:size-4 [&_svg]:shrink-0";

const activeClass =
  "bg-sidebar-accent text-sidebar-accent-foreground font-medium";

const themeButtonClass = (selected: boolean) =>
  cn(
    "flex min-h-9 min-w-0 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors",
    selected
      ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white"
      : "text-muted-foreground hover:text-foreground"
  );

const navigationItems = (language: Language) => [
  {
    href: AppRoute.Home.href(),
    label: translate(language, "common.home"),
    icon: House,
    active: (routeTag: string) => routeTag === "Home",
  },
  {
    href: AppRoute.Sets.href(),
    label: translate(language, "nav.sets"),
    icon: BookOpen,
    active: (routeTag: string) =>
      routeTag === "Sets" || routeTag === "Categoria" || routeTag === "Retake",
  },
  {
    href: AppRoute.CustomQuestions.href(),
    label: translate(language, "nav.myQuestions"),
    icon: SquarePen,
    active: (routeTag: string) => routeTag === "CustomQuestions",
  },
];

const LanguageSelect = (
  h: Html.H<typeof AppSidebarLeftMessage.Type>,
  options: {
    readonly language: Language;
    readonly triggerClass: string;
    readonly collapsed: boolean;
  }
) => {
  const languageCode = options.language.toUpperCase();
  const hideWhenCollapsed = options.collapsed ? "md:hidden" : undefined;

  return h.div
    .class(
      cn(
        "relative",
        options.collapsed &&
          "md:hover:bg-sidebar-accent md:hover:text-sidebar-accent-foreground md:has-[:focus-visible]:ring-ring/50 md:h-8 md:rounded-md md:has-[:focus-visible]:ring-2"
      )
    )
    .attr(
      "title",
      options.collapsed ? languageLabels[options.language] : undefined
    )
    .children(
      Icon(h, {
        icon: Globe,
        class: cn(
          "pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2",
          hideWhenCollapsed
        ),
      }),
      h.select
        .class(
          cn(
            options.triggerClass,
            "cursor-pointer appearance-none pr-8 pl-8",
            options.collapsed &&
              "md:absolute md:inset-0 md:z-10 md:pr-0 md:pl-0 md:opacity-0"
          )
        )
        .attr("aria-label", translate(options.language, "common.language"))
        .on("change", ({ value }) =>
          isLanguage(value)
            ? AppSidebarLeftMessage.PickedLanguage({ language: value })
            : undefined
        )
        .children(
          LANGUAGES.map((code: Language) =>
            h.option
              .key(code)
              .attr("value", code)
              .attr("selected", code === options.language ? "" : undefined)
              .children(languageLabels[code])
          )
        ),
      options.collapsed
        ? h.span
            .class(
              "pointer-events-none hidden text-xs font-semibold md:absolute md:inset-0 md:flex md:items-center md:justify-center"
            )
            .children(languageCode)
        : undefined,
      Icon(h, {
        icon: ChevronDown,
        class: cn(
          "pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2",
          hideWhenCollapsed
        ),
      })
    );
};

export const AppSidebarLeft = Html.component({
  name: "AppSidebarLeft",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    resolvedTheme: Schema.Literals(["light", "dark"]),
    collapsed: Schema.Boolean,
    mobileOpen: Schema.Boolean,
    routeTag: Schema.String,
  }),
  model: Schema.Struct({
    shareOpen: Schema.Boolean,
  }),
  message: AppSidebarLeftMessage,
  events: AppSidebarLeftEvents,
}).make({
  init: () => ({ shareOpen: false }),
  update: ($, message) =>
    AppSidebarLeftMessage.match(message, {
      PressedPanel: ({ pointerId, x, y }) =>
        $.emit(AppSidebarLeftEvents.PressedPanel({ pointerId, x, y })),
      PickedLanguage: ({ language }) =>
        $.emit(AppSidebarLeftEvents.RequestedLanguage({ language })),
      RequestedTheme: ({ theme }) =>
        $.emit(AppSidebarLeftEvents.RequestedTheme({ theme })),
      ClickedNavigation: () =>
        $.emit(AppSidebarLeftEvents.DismissedNavigation()),
      OpenedShare: () => $.evolve({ shareOpen: true }),
      ClosedShare: () => $.evolve({ shareOpen: false }),
      RequestedToggleSidebar: () =>
        $.emit(AppSidebarLeftEvents.RequestedToggleSidebar()),
    }),
  view: (h, model) => {
    const { language, resolvedTheme, collapsed, mobileOpen, routeTag } =
      h.props;
    const hideOnCollapse = collapsed ? "md:hidden" : undefined;
    const items = navigationItems(language);
    const menuButton = (active: boolean) =>
      cn(
        menuButtonClass,
        active && activeClass,
        collapsed && "md:size-8 md:justify-center md:p-2"
      );

    return h.aside
      .class(
        cn(
          "drawer-panel bg-sidebar text-sidebar-foreground fixed inset-y-0 left-0 z-10 flex w-72 shrink-0 touch-pan-y flex-col overflow-hidden border-r transition-[width] duration-200 ease-linear md:sticky md:top-0 md:z-auto md:h-svh md:translate-none",
          collapsed ? "md:w-12" : "md:w-64",
          mobileOpen
            ? "visible"
            : "pointer-events-none invisible md:pointer-events-auto md:visible"
        )
      )
      .on("pointerdown", ({ pointerId, x, y, pointerType }) =>
        pointerType === "touch"
          ? AppSidebarLeftMessage.PressedPanel({ pointerId, x, y })
          : undefined
      )
      .attr("data-side", "left")
      .attr("data-state", collapsed ? "collapsed" : "expanded")
      .attr("data-mobile-open", mobileOpen ? "true" : "false")
      .children(
        h.div.class("flex h-full min-h-0 flex-col").children(
          h.div.class("flex shrink-0 flex-col gap-2 p-2").children(
            h.a
              .class(
                cn(
                  "flex h-12 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm",
                  collapsed && "md:justify-center md:p-0"
                )
              )
              .attr("href", AppRoute.Home.href())
              .on("click", AppSidebarLeftMessage.ClickedNavigation())
              .children(
                h.div
                  .class(
                    "flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg"
                  )
                  .children(
                    h.img
                      .class("size-6")
                      .attrs({ src: "/bear2023.svg", alt: "" })
                  ),
                h.div
                  .class(
                    cn(
                      "grid flex-1 text-left text-sm leading-tight",
                      hideOnCollapse
                    )
                  )
                  .children(
                    h.span.class("truncate font-semibold").children("UrsSur"),
                    h.span
                      .class("text-sidebar-foreground/70 truncate text-xs")
                      .children(translate(language, "nav.tagline"))
                  )
              ),
            h.div.class("mt-2").children(
              LanguageSelect(h, {
                language,
                triggerClass: menuButton(false),
                collapsed,
              })
            ),
            h.fieldset
              .class(
                cn(
                  "bg-muted/70 grid min-w-0 grid-cols-2 gap-1 rounded-xl border p-1",
                  collapsed &&
                    "md:grid-cols-1 md:gap-0.5 md:border-0 md:bg-transparent md:p-0"
                )
              )
              .attr("aria-label", translate(language, "nav.theme"))
              .children(
                ...(
                  [
                    { theme: "light", icon: Sun, key: "nav.light" },
                    { theme: "dark", icon: Moon, key: "nav.dark" },
                  ] as const
                ).map((entry) =>
                  h.button
                    .class(
                      cn(
                        themeButtonClass(resolvedTheme === entry.theme),
                        collapsed && "md:size-8 md:min-h-8 md:px-0"
                      )
                    )
                    .attr("type", "button")
                    .attr(
                      "aria-pressed",
                      resolvedTheme === entry.theme ? "true" : "false"
                    )
                    .attr("aria-label", translate(language, entry.key))
                    .attr("title", translate(language, entry.key))
                    .on(
                      "click",
                      AppSidebarLeftMessage.RequestedTheme({
                        theme: entry.theme,
                      })
                    )
                    .children(
                      Icon(h, { icon: entry.icon, class: "size-4 shrink-0" }),
                      h.span
                        .class(cn("truncate", hideOnCollapse))
                        .children(translate(language, entry.key))
                    )
                )
              )
          ),
          h.div
            .class("relative flex w-full min-w-0 shrink-0 flex-col p-2")
            .children(
              h.ul.class("flex w-full min-w-0 flex-col gap-2").children(
                ...items.map((item) =>
                  h.li.class("group/menu-item relative").children(
                    h.a
                      .class(menuButton(item.active(routeTag)))
                      .attr("href", item.href)
                      .on("click", AppSidebarLeftMessage.ClickedNavigation())
                      .children(
                        Icon(h, { icon: item.icon }),
                        h.span
                          .class(cn("truncate", hideOnCollapse))
                          .children(item.label)
                      )
                  )
                )
              )
            ),
          h.div
            .class("relative flex w-full min-w-0 shrink-0 flex-col p-2")
            .children(
              h.ul.class("flex w-full min-w-0 flex-col gap-2").children(
                h.li.class("group/menu-item relative").children(
                  h.button
                    .class(menuButton(false))
                    .attr("type", "button")
                    .on("click", AppSidebarLeftMessage.OpenedShare())
                    .children(
                      Icon(h, { icon: Share2 }),
                      h.span
                        .class(cn("truncate", hideOnCollapse))
                        .children(translate(language, "nav.share"))
                    )
                )
              )
            ),
          h.div.class("mt-auto flex shrink-0 flex-col gap-2 p-2").children(
            Separator(h, { class: "mx-0" }),
            RestartProgress(h, {
              key: "restart",
              props: { language, collapsed },
              onEmit: {
                Restarted: () => AppSidebarLeftMessage.ClickedNavigation(),
              },
            })
          ),
          h.button
            .class(
              "hover:after:bg-sidebar-border absolute inset-y-0 right-0 z-20 hidden w-4 cursor-e-resize transition-all ease-linear after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] sm:flex"
            )
            .attr("type", "button")
            .attr("aria-label", "Toggle Sidebar")
            .attr("title", "Toggle Sidebar")
            .attr("tabindex", "-1")
            .on("click", AppSidebarLeftMessage.RequestedToggleSidebar())
        ),
        Modal(h, {
          key: "share",
          props: { open: model.shareOpen },
          onRequestClose: () => AppSidebarLeftMessage.ClosedShare(),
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
