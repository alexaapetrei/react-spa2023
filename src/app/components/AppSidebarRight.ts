import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Circle, CircleCheckBig, CircleX, RotateCcw } from "@lucide/icons";
import { cn } from "cn";
import { Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";

import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Progress } from "@/app/ui/progress.ts";
import { categoryLabel } from "@/lib/categories";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { categoryStats } from "@/lib/db/progress";
import type { QuizProgress } from "@/lib/db/progress";
import { LANGUAGES } from "@/lib/db/types";

import { Modal } from "./Modal.ts";

const QuizProgressModel = Schema.Struct({
  corecte: Schema.Array(Schema.String),
  gresite: Schema.Array(Schema.String),
});

const AppSidebarRightMessage = UiSchema.TaggedEnum({
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  ChangedProgress: { progress: QuizProgressModel },
  ChangedCustomQuestions: {
    counts: Schema.Record(Schema.String, Schema.Number),
  },
  RequestedOpenRetakeInfo: {},
  RequestedCloseRetakeInfo: {},
  DismissedNavigation: {},
});

const AppSidebarRightEvents = UiSchema.TaggedEnum({
  PressedPanel: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
  },
  DismissedNavigation: {},
});

const emptyProgress = () =>
  ({ corecte: [], gresite: [] }) satisfies QuizProgress;

const countByCategory = (questions: readonly StoredCustomQuestion[]) => {
  const counts = new Map<string, number>();
  for (const question of questions) {
    counts.set(question.categoria, (counts.get(question.categoria) ?? 0) + 1);
  }
  return Object.fromEntries(counts);
};

export const AppSidebarRight = Html.component({
  name: "AppSidebarRight",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    categoria: Schema.String,
    nr: Schema.Number,
    collapsed: Schema.Boolean,
    mobileOpen: Schema.Boolean,
    mobileOffset: Schema.NullOr(Schema.Number),
    settling: Schema.Boolean,
  }),
  model: Schema.Struct({
    progress: QuizProgressModel,
    customCounts: Schema.Record(Schema.String, Schema.Number),
    retakeInfoOpen: Schema.Boolean,
  }),
  message: AppSidebarRightMessage,
  events: AppSidebarRightEvents,
  queries: {
    categoria: {
      query: LoadCategoria,
      restore: false,
      args: ({ props }) => ({ language: props.language }),
    },
  },
}).make({
  init: () => ({
    progress: emptyProgress(),
    customCounts: {},
    retakeInfoOpen: false,
  }),
  update: ($, message) =>
    AppSidebarRightMessage.match(message, {
      ChangedProgress: ({ progress }) => $.evolve({ progress }),
      ChangedCustomQuestions: ({ counts }) =>
        $.evolve({ customCounts: counts }),
      RequestedOpenRetakeInfo: () => $.evolve({ retakeInfoOpen: true }),
      RequestedCloseRetakeInfo: () => $.evolve({ retakeInfoOpen: false }),
      PressedPanel: ({ pointerId, x, y }) =>
        $.emit(AppSidebarRightEvents.PressedPanel({ pointerId, x, y })),
      DismissedNavigation: () =>
        $.emit(AppSidebarRightEvents.DismissedNavigation()),
    }),
  subscriptions: () => [
    Subscription.make(
      "progress",
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.progress),
        Stream.map((progress) =>
          AppSidebarRightMessage.ChangedProgress({ progress })
        )
      )
    ),
    Subscription.make(
      "customQuestions",
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.customQuestions),
        Stream.map((questions) =>
          AppSidebarRightMessage.ChangedCustomQuestions({
            counts: countByCategory(questions),
          })
        )
      )
    ),
  ],
  view: (h, model) => {
    const {
      language,
      categoria,
      nr,
      collapsed,
      mobileOpen,
      mobileOffset,
      settling,
    } = h.props;
    const total = AsyncResult.match(h.queries.categoria, {
      onInitial: () => null,
      onFailure: () => null,
      onSuccess: ({ value }) =>
        (value[categoria]?.length ?? 0) + (model.customCounts[categoria] ?? 0),
    });
    const stats = categoryStats(
      {
        corecte: [...model.progress.corecte],
        gresite: [...model.progress.gresite],
      },
      categoria,
      total
    );
    const remaining =
      total === null ? null : Math.max(0, total - stats.answered);
    const ready = total !== null && stats.answered >= total;
    const retakeHref = AppRoute.Retake.href({
      params: { categoria, nr: "0" },
    });

    const offsetStyle: Record<string, string> = {};
    if (mobileOffset !== null) {
      offsetStyle.translate = `${mobileOffset}px 0`;
      offsetStyle.transition = settling
        ? "translate 200ms cubic-bezier(0.2, 0.8, 0.2, 1)"
        : "none";
    }

    return h.aside
      .class(
        cn(
          "bg-sidebar text-sidebar-foreground fixed inset-y-0 right-0 z-10 flex w-72 shrink-0 flex-col overflow-hidden border-l transition-[width] duration-200 ease-linear md:sticky md:top-0 md:z-auto md:h-svh",
          collapsed ? "md:w-0 md:border-0" : "md:w-80",
          mobileOpen
            ? "visible"
            : "pointer-events-none invisible md:pointer-events-auto md:visible"
        )
      )
      .style(offsetStyle)
      .on("pointerdown", ({ pointerId, x, y, pointerType }) =>
        pointerType === "touch"
          ? AppSidebarRightMessage.PressedPanel({ pointerId, x, y })
          : undefined
      )
      .attr("data-side", "right")
      .attr("data-state", collapsed ? "collapsed" : "expanded")
      .children(
        h.div.class("flex h-full min-h-0 w-72 flex-col").children(
          h.div.class("shrink-0 p-3").children(
            h.p.class("text-sidebar-foreground text-sm font-medium").children(
              translate(language, "test.setQuestionPosition", {
                category: categoryLabel(categoria),
                question: nr + 1,
                total: total ?? "?",
              })
            )
          ),
          h.div
            .class(
              "flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden p-2"
            )
            .children(
              h.div.class("w-full space-y-4 text-sm").children(
                h.div.class("flex flex-col gap-2").children(
                  h.div
                    .class(
                      "flex items-center gap-3 rounded-xl border border-green-500/30 bg-green-500/10 p-3"
                    )
                    .children(
                      Icon(h, {
                        icon: CircleCheckBig,
                        class: "size-5 shrink-0 text-green-500",
                      }),
                      h.p
                        .class("text-xl leading-none font-bold text-green-500")
                        .children(String(stats.correct)),
                      h.p
                        .class("text-muted-foreground ml-auto text-sm")
                        .children(translate(language, "common.right"))
                    ),
                  h.div
                    .class(
                      "flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3"
                    )
                    .children(
                      Icon(h, {
                        icon: CircleX,
                        class: "size-5 shrink-0 text-red-500",
                      }),
                      h.p
                        .class("text-xl leading-none font-bold text-red-500")
                        .children(String(stats.wrong)),
                      h.p
                        .class("text-muted-foreground ml-auto text-sm")
                        .children(translate(language, "common.wrong"))
                    ),
                  h.div
                    .class(
                      "border-border/50 bg-muted/40 flex items-center gap-3 rounded-xl border p-3"
                    )
                    .children(
                      Icon(h, {
                        icon: Circle,
                        class: "text-muted-foreground size-5 shrink-0",
                      }),
                      h.p
                        .class(
                          "text-muted-foreground text-xl leading-none font-bold"
                        )
                        .children(String(remaining ?? "?")),
                      h.p
                        .class("text-muted-foreground ml-auto text-sm")
                        .children(translate(language, "test.left"))
                    )
                ),
                h.div.class("space-y-2").children(
                  h.div
                    .class("flex items-center justify-between text-xs")
                    .children(
                      h.span
                        .class("text-muted-foreground")
                        .children(
                          `${stats.answered}${
                            total === null ? "" : ` / ${total}`
                          } ${translate(language, "test.answered")}`
                        ),
                      h.span
                        .class("font-semibold tabular-nums")
                        .children(`${stats.coverage ?? 0}%`)
                    ),
                  Progress(h, {
                    value: stats.coverage ?? 0,
                    class: "h-2.5 rounded-full",
                  })
                ),
                h.div
                  .class(
                    "border-border/50 flex items-center justify-between rounded-lg border px-3 py-2"
                  )
                  .children(
                    h.span
                      .class("text-muted-foreground text-xs")
                      .children(translate(language, "nav.accuracy")),
                    h.span
                      .class("text-sm font-semibold tabular-nums")
                      .children(`${stats.accuracy}%`)
                  )
              )
            ),
          stats.wrong > 0
            ? h.div.class("shrink-0 p-3").children(
                ready
                  ? h.a
                      .class(
                        cn(
                          buttonVariants({ variant: "outline", size: "sm" }),
                          "w-full"
                        )
                      )
                      .attr("href", retakeHref)
                      .on("click", AppSidebarRightMessage.DismissedNavigation())
                      .children(
                        Icon(h, { icon: RotateCcw, class: "size-4" }),
                        translate(language, "test.startRetest")
                      )
                  : h.button
                      .class(
                        cn(
                          buttonVariants({ variant: "outline", size: "sm" }),
                          "w-full"
                        )
                      )
                      .attr("type", "button")
                      .on(
                        "click",
                        AppSidebarRightMessage.RequestedOpenRetakeInfo()
                      )
                      .children(
                        Icon(h, { icon: RotateCcw, class: "size-4" }),
                        translate(language, "test.startRetest")
                      )
              )
            : undefined,
          Modal(h, {
            key: "retake-info",
            props: { open: model.retakeInfoOpen },
            onRequestClose: () =>
              AppSidebarRightMessage.RequestedCloseRetakeInfo(),
            title: translate(language, "test.retakeNotReadyTitle"),
            description: translate(language, "test.retakeNotReadyText"),
            closeLabel: translate(language, "common.cancel"),
            children: h.div.class("mt-4 flex justify-end").children(
              Button(h, {
                variant: "outline",
                size: "sm",
                onPress: AppSidebarRightMessage.RequestedCloseRetakeInfo(),
              }).children(translate(language, "common.ok"))
            ),
          })
        )
      );
  },
});
