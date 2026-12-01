import {
  Command,
  Component,
  Mount,
  Router,
  Subscription,
  UiSchema,
} from "@effect/ui";
import { Html } from "@effect/ui/html";
import { RotateCcw } from "@lucide/icons";
import { create } from "canvas-confetti";
import { cn } from "cn";
import { Effect, Schema, Stream } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Progress } from "@/app/ui/progress.ts";
import { categoryStats } from "@/lib/db/progress";
import { LANGUAGES } from "@/lib/db/types";

import { Modal } from "./Modal.ts";

const confettiColors = ["#22c55e", "#3b82f6", "#eab308", "#ef4444", "#a855f7"];

const confettiDuration = 2000;

const confettiCanvasClass =
  "pointer-events-none fixed inset-0 z-50 h-full w-full";

const DrawConfetti = Mount.make(
  "DrawConfetti",
  {},
  (canvas: HTMLCanvasElement) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const cannon = create(canvas, { resize: true });
        const end = Date.now() + confettiDuration;
        let frame = 0;

        const burst = (): void => {
          cannon({
            particleCount: 3,
            angle: 60,
            spread: 55,
            origin: { x: 0 },
            colors: confettiColors,
          });
          cannon({
            particleCount: 3,
            angle: 120,
            spread: 55,
            origin: { x: 1 },
            colors: confettiColors,
          });
          if (Date.now() < end) {
            frame = requestAnimationFrame(burst);
          }
        };

        burst();

        return () => {
          cancelAnimationFrame(frame);
          cannon.reset();
        };
      }),
      (stop) => Effect.sync(stop)
    ).pipe(Effect.as(Component.noop))
);

const FinishedCardMessage = UiSchema.TaggedEnum({
  OpenedReset: {},
  ClosedReset: {},
  ConfirmedReset: {},
});

export class ResetCategory extends Command.Service<ResetCategory>()(
  "finished/ResetCategory",
  { args: { categoria: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildCategoryResetter() {
      const userData = yield* UserData;
      return ({ categoria }: { readonly categoria: string }) =>
        userData.resetProgress(categoria);
    })
  );
}

const goToCategoryStart = (categoria: string) =>
  Router.push(
    AppRoute,
    AppRoute.Categoria({ params: { categoria, nr: "0" } })
  ).pipe(Command.asNoop);

const ProgressModel = Schema.Struct({
  corecte: Schema.Array(Schema.String),
  gresite: Schema.Array(Schema.String),
});

const progressOf = (model: {
  readonly corecte: readonly string[];
  readonly gresite: readonly string[];
}) => ({ corecte: [...model.corecte], gresite: [...model.gresite] });

const FinishedCardBase = Html.component({
  name: "FinishedCard",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    categoria: Schema.String,
    correct: Schema.Number,
    wrong: Schema.Number,
    total: Schema.Number,
  }),
  model: Schema.Struct({ resetOpen: Schema.Boolean }),
  message: FinishedCardMessage,
}).make({
  init: () => ({ resetOpen: false }),
  update: ($, message) =>
    FinishedCardMessage.match(message, {
      OpenedReset: () => $.evolve({ resetOpen: true }),
      ClosedReset: () => $.evolve({ resetOpen: false }),
      ConfirmedReset: () =>
        $.evolve({ resetOpen: false })
          .run(
            ResetCategory.make({ categoria: $.props.categoria }),
            goToCategoryStart($.props.categoria)
          )
          .viewTransition(),
    }),
  view: (h, model) => {
    const { language, categoria, correct, wrong, total } = h.props;
    const answered = correct + wrong;
    const showStats = answered > 0;
    const score = showStats ? Math.round((correct / answered) * 100) : 100;
    const cleared = wrong === 0;
    const rightLabel = translate(language, "common.right");
    const wrongLabel = translate(language, "common.wrong");
    const resetLabel = translate(language, "common.resetCategory");

    return h.div.class("animate-in fade-in zoom-in duration-500").children(
      cleared
        ? h.canvas
            .class(confettiCanvasClass)
            .attr("aria-hidden", "true")
            .onMount(DrawConfetti({}))
        : undefined,
      Card(h, { class: "mx-auto max-w-md" }).children(
        CardHeader(h).children(
          CardTitle(h).children(
            translate(language, cleared ? "test.finished" : "test.done")
          ),
          CardDescription(h).children(translate(language, "test.congrats"))
        ),
        showStats
          ? CardContent(h, { class: "space-y-3" }).children(
              h.div
                .class("flex justify-between text-sm font-medium")
                .children(
                  h.span
                    .class("text-green-600")
                    .children(`✓ ${correct} ${rightLabel}`),
                  h.span
                    .class("text-red-500")
                    .children(`✗ ${wrong} ${wrongLabel}`)
                ),
              Progress(h, { value: score, class: "h-2" }),
              h.p.class("text-muted-foreground text-center text-xs").children(
                translate(language, "test.scoreOf", {
                  score,
                  answered,
                  total,
                })
              )
            )
          : undefined,
        CardFooter(h, { class: "justify-center gap-2" }).children(
          cleared
            ? h.a
                .class(cn(buttonVariants({ variant: "outline" })))
                .attr("href", AppRoute.Home.href())
                .children(translate(language, "common.home"))
            : h.a
                .class(cn(buttonVariants()))
                .attr(
                  "href",
                  AppRoute.Retake.href({ params: { categoria, nr: "0" } })
                )
                .children(
                  Icon(h, { icon: RotateCcw, class: "mr-2 h-4 w-4" }),
                  translate(language, "test.startRetest")
                ),
          cleared
            ? Button(h, {
                variant: "ghost",
                size: "sm",
                class: "text-muted-foreground",
                onPress: FinishedCardMessage.OpenedReset(),
              }).children(
                Icon(h, { icon: RotateCcw, class: "mr-1.5 h-3.5 w-3.5" }),
                resetLabel
              )
            : undefined
        )
      ),
      Modal(h, {
        key: "reset",
        props: { open: model.resetOpen },
        onRequestClose: () => FinishedCardMessage.ClosedReset(),
        title: translate(language, "common.resetCategoryConfirmTitle"),
        description: translate(language, "common.resetCategoryConfirmText"),
        closeLabel: translate(language, "common.cancel"),
        children: h.div.class("mt-4 flex justify-end gap-2").children(
          Button(h, {
            variant: "outline",
            onPress: FinishedCardMessage.ClosedReset(),
          }).children(translate(language, "common.cancel")),
          Button(h, {
            variant: "destructive",
            onPress: FinishedCardMessage.ConfirmedReset(),
          }).children(
            Icon(h, { icon: RotateCcw, class: "mr-2 h-4 w-4" }),
            resetLabel
          )
        ),
      })
    );
  },
});

export const FinishedCard = Component.provide(FinishedCardBase, [
  ResetCategory.layer,
]);

const CategoryFinishedCardMessage = UiSchema.TaggedEnum({
  ChangedProgress: { progress: ProgressModel },
});

export const CategoryFinishedCard = Html.component({
  name: "CategoryFinishedCard",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    categoria: Schema.String,
    total: Schema.Number,
  }),
  model: Schema.Struct({ progress: ProgressModel }),
  message: CategoryFinishedCardMessage,
}).make({
  init: () => ({ progress: { corecte: [], gresite: [] } }),
  update: ($, message) =>
    CategoryFinishedCardMessage.match(message, {
      ChangedProgress: ({ progress }) => $.evolve({ progress }),
    }),
  subscriptions: () => [
    Subscription.make(
      "progress",
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.progress),
        Stream.map((progress) =>
          CategoryFinishedCardMessage.ChangedProgress({ progress })
        )
      )
    ),
  ],
  view: (h, model) => {
    const stats = categoryStats(progressOf(model.progress), h.props.categoria);
    return FinishedCard(h, {
      key: "finished",
      props: {
        language: h.props.language,
        categoria: h.props.categoria,
        correct: stats.correct,
        wrong: stats.wrong,
        total: h.props.total,
      },
    });
  },
});
