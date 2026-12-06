import type { Html } from "@effect/ui/html";

import { corpusQuestionCount } from "@/app/pages/custom-questions/counts.ts";
import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import type { StoredCategory } from "@/lib/db/categories";
import { labelFor } from "@/lib/db/categories";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { categoryStats } from "@/lib/db/progress";
import type { Language } from "@/lib/db/types";

export const RAIL_SECTIONS = ["home", "sets", "questions"] as const;

export type RailSection = (typeof RAIL_SECTIONS)[number];

export interface SetRow {
  readonly id: string;
  readonly label: string;
  readonly total: number;
  readonly answered: number;
}

export interface QuestionRow {
  readonly id: string;
  readonly label: string;
  readonly count: number;
  readonly builtIn: boolean;
}

type SectionElement<Msg> = ReturnType<Html.H<Msg>["section"]>;

const sectionClass = "flex flex-col gap-2";

const headingClass =
  "text-muted-foreground text-xs font-semibold tracking-wider uppercase";

const listClass = "flex flex-col gap-1";

const rowClass =
  "hover:bg-muted focus-visible:ring-ring/50 flex min-h-11 min-w-0 flex-col justify-center gap-0.5 rounded-lg px-2 py-1.5 transition-colors focus-visible:ring-2 focus-visible:outline-none";

const activeRowClass = "bg-muted";

const labelClass = "min-w-0 truncate text-sm font-medium";

const metaClass = "text-muted-foreground text-xs tabular-nums";

const emptyClass = "text-muted-foreground px-2 py-1 text-sm";

const rowClassFor = (active: boolean): string =>
  active ? `${rowClass} ${activeRowClass}` : rowClass;

const metaText = (value: number, total: number, label: string): string =>
  `${value} / ${total} ${label}`;

export const setsRows = (options: {
  readonly categories: readonly StoredCategory[];
  readonly customCounts: readonly {
    readonly id: string;
    readonly count: number;
  }[];
  readonly progress: {
    readonly corecte: readonly string[];
    readonly gresite: readonly string[];
  };
  readonly language: Language;
}): readonly SetRow[] =>
  options.categories.map((category) => {
    const custom = options.customCounts.find(
      (entry) => entry.id === category.id
    );
    const stats = categoryStats(
      {
        corecte: options.progress.corecte,
        gresite: options.progress.gresite,
      },
      category.id
    );
    return {
      answered: stats.correct + stats.wrong,
      id: category.id,
      label: labelFor(category, options.language),
      total: corpusQuestionCount(category.id) + (custom?.count ?? 0),
    };
  });

export const questionRows = (options: {
  readonly categories: readonly StoredCategory[];
  readonly customQuestions: readonly StoredCustomQuestion[];
  readonly language: Language;
}): readonly QuestionRow[] =>
  options.categories.map((category) => ({
    builtIn: category.builtIn,
    count: options.customQuestions.filter(
      (question) => question.categoria === category.id
    ).length,
    id: category.id,
    label: labelFor(category, options.language),
  }));

export const HomeSection = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly language: Language;
    readonly answered: number;
    readonly total: number;
    readonly accuracy: number;
    readonly continueHref: string;
    readonly continueLabel: string;
    readonly heading?: boolean | undefined;
  }
): SectionElement<Msg> =>
  h.section
    .class(sectionClass)
    .attr("data-slot", "sidebar-home")
    .children(
      options.heading === false
        ? undefined
        : h.h2
            .class(headingClass)
            .children(translate(options.language, "common.home")),
      h.div
        .class("flex flex-col gap-1")
        .children(
          h.h3
            .class("text-sm font-semibold")
            .children(translate(options.language, "sidebar.continue")),
          h.a
            .class(rowClass)
            .attr("href", options.continueHref)
            .children(h.span.class(labelClass).children(options.continueLabel))
        ),
      h.div
        .class("flex flex-col gap-1")
        .children(
          h.h3
            .class(headingClass)
            .children(translate(options.language, "sidebar.overallProgress")),
          h.dl
            .class("flex flex-col gap-1 text-sm")
            .children(
              h.div
                .class("flex items-center justify-between gap-2")
                .children(
                  h.dt
                    .class("text-muted-foreground")
                    .children(translate(options.language, "test.answered")),
                  h.dd
                    .class("font-semibold tabular-nums")
                    .children(`${options.answered} / ${options.total}`)
                ),
              h.div
                .class("flex items-center justify-between gap-2")
                .children(
                  h.dt
                    .class("text-muted-foreground")
                    .children(translate(options.language, "nav.accuracy")),
                  h.dd
                    .class("font-semibold tabular-nums")
                    .children(`${options.accuracy}%`)
                )
            )
        )
    );

export const SetsSection = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly language: Language;
    readonly rows: readonly SetRow[];
    readonly heading?: boolean | undefined;
  }
): SectionElement<Msg> =>
  h.section
    .class(sectionClass)
    .attr("data-slot", "sidebar-sets")
    .children(
      options.heading === false
        ? undefined
        : h.h2
            .class(headingClass)
            .children(translate(options.language, "nav.sets")),
      options.rows.length === 0
        ? h.p
            .class(emptyClass)
            .children(translate(options.language, "sidebar.emptySets"))
        : h.ul.class(listClass).children(
            ...options.rows.map((row) =>
              h.li.key(row.id).children(
                h.a
                  .class(rowClass)
                  .attr(
                    "href",
                    AppRoute.Categoria.href({
                      params: { categoria: row.id, nr: String(row.answered) },
                    })
                  )
                  .children(
                    h.span.class(labelClass).children(row.label),
                    h.span
                      .class(metaClass)
                      .children(
                        metaText(
                          row.answered,
                          row.total,
                          translate(options.language, "test.answered")
                        )
                      )
                  )
              )
            )
          )
    );

export const QuestionsSection = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly language: Language;
    readonly rows: readonly QuestionRow[];
    readonly activeId?: string | undefined;
    readonly heading?: boolean | undefined;
  }
): SectionElement<Msg> =>
  h.section
    .class(sectionClass)
    .attr("data-slot", "sidebar-questions")
    .children(
      options.heading === false
        ? undefined
        : h.h2
            .class(headingClass)
            .children(translate(options.language, "nav.myQuestions")),
      h.a
        .class(rowClass)
        .attr("href", AppRoute.CustomQuestions.href())
        .children(
          h.span
            .class(labelClass)
            .children(translate(options.language, "sidebar.newQuestion"))
        ),
      options.rows.length === 0
        ? h.p
            .class(emptyClass)
            .children(translate(options.language, "sidebar.emptyQuestions"))
        : h.ul.class(listClass).children(
            ...options.rows.map((row) => {
              const active = row.id === options.activeId;
              return h.li.key(row.id).children(
                h.a
                  .class(rowClassFor(active))
                  .attr(
                    "href",
                    AppRoute.CustomQuestions.href({
                      search: { category: row.id },
                    })
                  )
                  .attr("aria-current", active ? "page" : undefined)
                  .children(
                    h.span.class(labelClass).children(row.label),
                    h.span.class(metaClass).children(String(row.count))
                  )
              );
            })
          )
    );
