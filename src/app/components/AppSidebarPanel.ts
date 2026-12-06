import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { PanelLeft } from "@lucide/icons";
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
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import {
  HomeSection,
  RAIL_SECTIONS,
  SetsSection,
  setsRows,
} from "./sidebar/AppSidebarSections.ts";
import type { RailSection, SetRow } from "./sidebar/AppSidebarSections.ts";

const AppSidebarPanelMessage = UiSchema.TaggedEnum({
  SelectedCategory: { id: Schema.String },
  RequestedTogglePin: {},
  HoveredPanel: {},
  LeftPanel: {},
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  DismissedNavigation: {},
});

const AppSidebarPanelEvents = UiSchema.TaggedEnum({
  SelectedCategory: { id: Schema.String },
  RequestedTogglePin: {},
  HoveredPanel: {},
  LeftPanel: {},
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  DismissedNavigation: {},
});

const noop = (): undefined => undefined;

const sectionTitleKey = (section: RailSection): string => {
  if (section === "sets") {
    return "nav.sets";
  }
  return section === "questions" ? "nav.myQuestions" : "common.home";
};

interface SectionBodyOptions {
  readonly language: Language;
  readonly section: RailSection;
  readonly sets: readonly SetRow[];
  readonly answered: number;
  readonly total: number;
  readonly accuracy: number;
  readonly continueHref: string;
  readonly continueLabel: string;
  readonly activeCategory?: string | undefined;
  readonly activeSet?: string | undefined;
}

const SectionBody = (
  h: Html.H<typeof AppSidebarPanelMessage.Type>,
  options: SectionBodyOptions
) => {
  if (options.section === "home") {
    return HomeSection(h, {
      language: options.language,
      answered: options.answered,
      total: options.total,
      accuracy: options.accuracy,
      continueHref: options.continueHref,
      continueLabel: options.continueLabel,
      heading: false,
    });
  }
  if (options.section === "sets") {
    return SetsSection(h, {
      language: options.language,
      rows: options.sets,
      activeCategory: options.activeSet,
      heading: false,
    });
  }
  return CategoryPanel(h, {
    key: "categories",
    props: {
      selected: options.activeCategory,
      variant: "rail" as const,
      heading: false,
    },
    onEmit: {
      Selected: ({ id }) => AppSidebarPanelMessage.SelectedCategory({ id }),
      RequestedClose: noop,
      RequestedReveal: noop,
      ChangedView: noop,
      CommandApplied: noop,
    },
  });
};

const continueRowOf = (rows: readonly SetRow[]): SetRow | undefined =>
  rows.find((row) => row.answered > 0 && row.answered < row.total) ?? rows[0];

export const AppSidebarPanel = Html.component({
  name: "AppSidebarPanel",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    section: Schema.Literals(RAIL_SECTIONS),
    mode: Schema.Literals(["preview", "pinned"]),
    canPin: Schema.Boolean,
    activeCategory: Schema.optional(Schema.String),
    activeSet: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({}),
  message: AppSidebarPanelMessage,
  events: AppSidebarPanelEvents,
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
  init: () => ({}),
  update: ($, message) =>
    AppSidebarPanelMessage.match(message, {
      SelectedCategory: ({ id }) =>
        $.emit(AppSidebarPanelEvents.SelectedCategory({ id })),
      RequestedTogglePin: () =>
        $.emit(AppSidebarPanelEvents.RequestedTogglePin()),
      HoveredPanel: () => $.emit(AppSidebarPanelEvents.HoveredPanel()),
      LeftPanel: () => $.emit(AppSidebarPanelEvents.LeftPanel()),
      PressedPanel: ({ pointerId, x, y }) =>
        $.emit(AppSidebarPanelEvents.PressedPanel({ pointerId, x, y })),
      DismissedNavigation: () =>
        $.emit(AppSidebarPanelEvents.DismissedNavigation()),
    }),
  view: (h, _model) => {
    const { language, section, mode, canPin, activeCategory, activeSet } =
      h.props;
    const categories = categoriesOf(h.queries.categories);
    const progress = progressOf(h.queries.progress);
    const setRows = setsRows({
      categories,
      customCounts: categoryCountsOf(h.queries.categoryCounts),
      progress,
      language,
    });
    const answered = setRows.reduce((sum, row) => sum + row.answered, 0);
    const total = setRows.reduce((sum, row) => sum + row.total, 0);
    const accuracy =
      answered === 0
        ? 0
        : Math.round((progress.corecte.length / answered) * 100);
    const continueRow = continueRowOf(setRows);
    const continueHref =
      continueRow === undefined
        ? AppRoute.Sets.href()
        : AppRoute.Categoria.href({
            params: {
              categoria: continueRow.id,
              nr: String(continueRow.answered),
            },
          });
    const pinned = mode === "pinned";
    const content = SectionBody(h, {
      language,
      section,
      sets: setRows,
      answered,
      total,
      accuracy,
      continueHref,
      continueLabel: continueRow?.label ?? translate(language, "nav.sets"),
      activeCategory,
      activeSet,
    });

    return h.aside
      .class(
        cn(
          "sidebar-panel bg-sidebar text-sidebar-foreground hidden shrink-0 flex-col overflow-hidden border-r md:flex",
          pinned
            ? "border-border/60 sticky top-0 z-auto h-svh w-[355px]"
            : "border-border/60 absolute top-0 left-[60px] z-40 h-svh w-[355px] rounded-r-xl border shadow-2xl"
        )
      )
      .attr("data-slot", "sidebar-panel")
      .attr("data-mode", mode)
      .attr("id", "sidebar-panel")
      .attr("aria-label", translate(language, "nav.panelLabel"))
      .on("pointerenter", AppSidebarPanelMessage.HoveredPanel())
      .on("pointerleave", AppSidebarPanelMessage.LeftPanel())
      .children(
        h.div
          .class(
            "border-border/60 flex h-12 shrink-0 items-center gap-1 border-b px-2"
          )
          .children(
            h.h2
              .class("min-w-0 flex-1 truncate px-1 text-sm font-semibold")
              .children(translate(language, sectionTitleKey(section))),
            canPin
              ? Button(h, {
                  variant: "ghost",
                  size: "icon-sm",
                  onPress: AppSidebarPanelMessage.RequestedTogglePin(),
                })
                  .attr(
                    "aria-label",
                    translate(
                      language,
                      pinned ? "nav.unpinPanel" : "nav.pinPanel"
                    )
                  )
                  .attr("aria-pressed", pinned ? "true" : "false")
                  .attr(
                    "title",
                    translate(
                      language,
                      pinned ? "nav.unpinPanel" : "nav.pinPanel"
                    )
                  )
                  .children(Icon(h, { icon: PanelLeft }))
              : undefined
          ),
        h.div
          .class("min-h-0 flex-1 overflow-y-auto overscroll-contain p-2")
          .children(content)
      );
  },
});
