import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { BookOpen, House, SquarePen } from "@lucide/icons";
import { cn } from "cn";
import { Schema } from "effect";

import { CategoryPanel } from "@/app/pages/custom-questions/CategoryPanel.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CategoryCountsQuery,
  categoryCountsOf,
} from "@/app/queries/CategoryCounts.ts";
import { Progress, progressOf } from "@/app/queries/Progress.ts";
import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { THEMES } from "@/app/services/theme.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Tooltip } from "@/app/ui/tooltip.ts";
import { categoryStats } from "@/lib/db/progress";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import {
  HomeSection,
  RAIL_SECTIONS,
  SetsSection,
  setsRows,
} from "./sidebar/AppSidebarSections.ts";
import type { RailSection, SetRow } from "./sidebar/AppSidebarSections.ts";
import { SidebarUtilities } from "./SidebarUtilities.ts";

const AppSidebarLeftMessage = UiSchema.TaggedEnum({
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  PickedSection: { section: Schema.Literals(RAIL_SECTIONS) },
  PickedCategory: { id: Schema.String },
  PickedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  ClickedNavigation: {},
  RequestedToggleSidebar: {},
});

const AppSidebarLeftEvents = UiSchema.TaggedEnum({
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  SelectedCategory: { id: Schema.String },
  RequestedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  DismissedNavigation: {},
  RequestedToggleSidebar: {},
});

const noop = (): undefined => undefined;

const sectionForRoute = (routeTag: string): RailSection => {
  switch (routeTag) {
    case "Sets":
    case "Categoria":
    case "Retake": {
      return "sets";
    }
    case "CustomQuestions": {
      return "questions";
    }
    default: {
      return "home";
    }
  }
};

const sectionEntries = (language: Parameters<typeof translate>[0]) =>
  [
    {
      section: "home",
      label: translate(language, "common.home"),
      icon: House,
    },
    {
      section: "sets",
      label: translate(language, "nav.sets"),
      icon: BookOpen,
    },
    {
      section: "questions",
      label: translate(language, "nav.myQuestions"),
      icon: SquarePen,
    },
  ] as const;

const sectionButtonClass = (active: boolean) =>
  cn(
    "flex h-11 w-full items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none",
    active
      ? "bg-sidebar-accent text-sidebar-accent-foreground"
      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
  );

const continueRow = (rows: readonly SetRow[]): SetRow | null => {
  let best: SetRow | null = null;
  for (const row of rows) {
    if (row.answered > 0 && (best === null || row.answered > best.answered)) {
      best = row;
    }
  }
  return best;
};

const sectionContent = (
  h: Html.H<typeof AppSidebarLeftMessage.Type>,
  options: {
    readonly section: RailSection;
    readonly language: Language;
    readonly setRows: readonly SetRow[];
    readonly activeCategory?: string | undefined;
    readonly home: {
      readonly answered: number;
      readonly total: number;
      readonly accuracy: number;
      readonly continueHref: string;
      readonly continueLabel: string;
    };
  }
) => {
  if (options.section === "sets") {
    return SetsSection(h, {
      language: options.language,
      rows: options.setRows,
    });
  }
  if (options.section === "questions") {
    return CategoryPanel(h, {
      key: "categories",
      props: {
        selected: options.activeCategory,
        variant: "rail" as const,
        heading: false,
      },
      onEmit: {
        Selected: ({ id }) => AppSidebarLeftMessage.PickedCategory({ id }),
        RequestedClose: noop,
        RequestedReveal: noop,
        ChangedView: noop,
        CommandApplied: noop,
      },
    });
  }
  return HomeSection(h, { language: options.language, ...options.home });
};

export const AppSidebarLeft = Html.component({
  name: "AppSidebarLeft",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    resolvedTheme: Schema.Literals(["light", "dark"]),
    collapsed: Schema.Boolean,
    mobileOpen: Schema.Boolean,
    routeTag: Schema.String,
    activeCategory: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    section: Schema.Literals(RAIL_SECTIONS),
  }),
  message: AppSidebarLeftMessage,
  events: AppSidebarLeftEvents,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
    progress: {
      query: Progress,
      args: () => ({}),
    },
    categoryCounts: {
      query: CategoryCountsQuery,
      args: () => ({}),
    },
  },
}).make({
  init: ($) => ({ section: sectionForRoute($.props.routeTag) }),
  update: ($, message) =>
    AppSidebarLeftMessage.match(message, {
      PressedPanel: ({ pointerId, x, y }) =>
        $.emit(AppSidebarLeftEvents.PressedPanel({ pointerId, x, y })),
      PickedSection: ({ section }) => $.evolve({ section }),
      PickedCategory: ({ id }) =>
        $.emit(AppSidebarLeftEvents.SelectedCategory({ id })).emit(
          AppSidebarLeftEvents.DismissedNavigation()
        ),
      PickedLanguage: ({ language }) =>
        $.emit(AppSidebarLeftEvents.RequestedLanguage({ language })),
      RequestedTheme: ({ theme }) =>
        $.emit(AppSidebarLeftEvents.RequestedTheme({ theme })),
      ClickedNavigation: () =>
        $.emit(AppSidebarLeftEvents.DismissedNavigation()),
      RequestedToggleSidebar: () =>
        $.emit(AppSidebarLeftEvents.RequestedToggleSidebar()),
    }),
  view: (h, model) => {
    const { language, resolvedTheme, collapsed, mobileOpen, activeCategory } =
      h.props;
    const hideOnCollapse = collapsed ? "md:hidden" : undefined;
    const categories = categoriesOf(h.queries.categories);
    const customCounts = categoryCountsOf(h.queries.categoryCounts);
    const progress = progressOf(h.queries.progress);
    const setRows = setsRows({
      categories,
      customCounts,
      progress,
      language,
    });
    let answered = 0;
    let total = 0;
    let correct = 0;
    for (const row of setRows) {
      answered += row.answered;
      total += row.total;
    }
    for (const category of categories) {
      correct += categoryStats(progress, category.id).correct;
    }
    const accuracy =
      answered === 0 ? 0 : Math.round((correct / answered) * 100);
    const next = continueRow(setRows);
    const continueHref =
      next === null
        ? AppRoute.Sets.href()
        : AppRoute.Categoria.href({
            params: { categoria: next.id, nr: String(next.answered) },
          });
    const continueLabel = next?.label ?? translate(language, "nav.sets");

    const content = sectionContent(h, {
      section: model.section,
      language,
      setRows,
      activeCategory,
      home: {
        answered,
        total,
        accuracy,
        continueHref,
        continueLabel,
      },
    });

    return h.aside
      .class(
        cn(
          "drawer-panel bg-sidebar text-sidebar-foreground fixed inset-y-0 left-0 z-10 flex w-72 shrink-0 touch-pan-y flex-col overflow-hidden border-r transition-[width] duration-200 ease-linear md:hidden",
          collapsed ? "md:w-12" : "md:w-64",
          mobileOpen ? "visible" : "pointer-events-none invisible"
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
              )
          ),
          h.div.class("shrink-0 p-2").children(
            h.div
              .class("grid grid-cols-3 gap-1")
              .attr("role", "group")
              .attr("aria-label", translate(language, "nav.sections"))
              .children(
                ...sectionEntries(language).map((entry) =>
                  Tooltip(h, { label: entry.label, side: "bottom" })
                    .key(entry.section)
                    .children(
                      h.button
                        .class(
                          sectionButtonClass(model.section === entry.section)
                        )
                        .attr("type", "button")
                        .attr(
                          "aria-pressed",
                          model.section === entry.section ? "true" : "false"
                        )
                        .attr("aria-label", entry.label)
                        .attr("data-section", entry.section)
                        .on(
                          "click",
                          AppSidebarLeftMessage.PickedSection({
                            section: entry.section,
                          })
                        )
                        .children(
                          Icon(h, { icon: entry.icon, class: "size-4" })
                        )
                    )
                )
              )
          ),
          h.div
            .class(
              "flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-2"
            )
            .on("click", () =>
              model.section === "questions"
                ? undefined
                : AppSidebarLeftMessage.ClickedNavigation()
            )
            .children(content),
          h.div.class("mt-auto flex shrink-0 flex-col gap-2 p-2").children(
            SidebarUtilities(h, {
              key: "utilities",
              props: {
                language,
                resolvedTheme,
                compact: false,
              },
              onEmit: {
                RequestedLanguage: ({ language: nextLanguage }) =>
                  AppSidebarLeftMessage.PickedLanguage({
                    language: nextLanguage,
                  }),
                RequestedTheme: ({ theme }) =>
                  AppSidebarLeftMessage.RequestedTheme({ theme }),
                DismissedNavigation: () =>
                  AppSidebarLeftMessage.ClickedNavigation(),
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
        )
      );
  },
});
