import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ArrowRight, Check, Circle, X } from "@lucide/icons";
import { cn } from "cn";
import { Schema, Stream } from "effect";

import { UserData } from "@/app/services/user-data.ts";
import { Button } from "@/app/ui/button.ts";
import { Card, CardContent } from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Image, StoredImage } from "@/app/ui/image.ts";
import type { MediaId } from "@/lib/db/types";
import type { Category, QuizContent } from "@/lib/quiz-types";

interface ContentParts {
  readonly text: string;
  readonly imageId: MediaId | undefined;
}

const contentParts = (content: QuizContent): ContentParts => {
  if (typeof content === "string") {
    return { text: content, imageId: undefined };
  }
  return {
    text: Object.values(content.text)[0] ?? "",
    imageId: content.imageId,
  };
};

export const correctKeysOf = (question: Category): readonly string[] =>
  question.v.replaceAll(",", "").split("");

const answerStateClass = (
  checked: boolean,
  isCorrect: boolean,
  isSelected: boolean
): string => {
  if (checked) {
    if (isCorrect && isSelected) {
      return "border-green-500 bg-green-50 dark:border-green-400 dark:bg-green-900/30";
    }
    if (isCorrect) {
      return "border-green-500 opacity-75 dark:border-green-400";
    }
    if (isSelected) {
      return "border-red-500 bg-red-50 dark:border-red-400 dark:bg-red-900/30";
    }
    return "border-input opacity-40";
  }
  if (isSelected) {
    return "border-primary bg-primary/10 dark:border-sky-400 dark:bg-sky-400/10 dark:ring-1 dark:ring-sky-400/50";
  }
  return "border-input hover:border-primary/50 hover:bg-accent/30 dark:hover:border-neutral-500";
};

const MediaImageMessage = UiSchema.TaggedEnum({
  ChangedMediaUrl: { url: Schema.NullOr(Schema.String) },
});

const isMediaId = (value: unknown): value is MediaId =>
  typeof value === "string";

export const MediaImage = Html.component({
  name: "MediaImage",
  props: Schema.Struct({
    imageId: Schema.declare(isMediaId),
    alt: Schema.String,
    class: Schema.String,
  }),
  model: Schema.Struct({ url: Schema.NullOr(Schema.String) }),
  message: MediaImageMessage,
}).make({
  init: () => ({ url: null }),
  update: ($, message) =>
    MediaImageMessage.match(message, {
      ChangedMediaUrl: ({ url }) => $.evolve({ url }),
    }),
  subscriptions: ({ props }) => [
    Subscription.make("mediaUrl", props.imageId, (imageId) =>
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.mediaUrl(imageId)),
        Stream.map((url) =>
          MediaImageMessage.ChangedMediaUrl({ url: url ?? null })
        )
      )
    ),
  ],
  view: (h, model) =>
    h.span.class("contents").children(
      StoredImage(h, {
        src: model.url ?? undefined,
        alt: h.props.alt,
        class: h.props.class,
      })
    ),
});

export interface TestViewOptions<Msg> {
  readonly question: Category;
  readonly categoria: string;
  readonly selected: readonly string[];
  readonly checked: boolean;
  readonly checkLabel: string;
  readonly nextLabel: string;
  readonly onToggleAnswer: (key: string) => Msg;
  readonly onVerify: Msg;
  readonly onNext: Msg;
}

const answerClass =
  "relative flex w-full items-center gap-4 rounded-xl border-2 px-4 py-4 text-left transition-colors";

const actionButtonClass =
  "h-12 w-full text-base bg-green-50 text-green-950 hover:bg-green-100 dark:bg-green-900 dark:text-green-50 dark:hover:bg-green-800 dark:disabled:bg-neutral-800/60 dark:disabled:text-neutral-300";

export const TestView = <Msg>(
  h: Html.H<Msg>,
  options: TestViewOptions<Msg>
) => {
  const { question, categoria, selected, checked } = options;
  const questionContent = contentParts(question.q);
  const hasImage =
    questionContent.imageId !== undefined || (question.i ?? 0) > 0;
  const correctKeys = correctKeysOf(question);

  const answers = h.div.class("space-y-3").children(
    ...Object.keys(question.ans).map((answer) => {
      const isCorrect = correctKeys.includes(answer);
      const answerContent = contentParts(question.ans[answer]);
      const isSelected = selected.includes(answer);
      const stateClass = answerStateClass(checked, isCorrect, isSelected);
      const marker = checked && (isCorrect || isSelected);

      return h.button
        .class(cn(answerClass, stateClass))
        .attr("type", "button")
        .attr("aria-pressed", isSelected ? "true" : "false")
        .disabled(checked)
        .on("click", options.onToggleAnswer(answer))
        .children(
          marker
            ? h.span.class("absolute top-0.5 left-0.5").children(
                isCorrect && isSelected
                  ? Icon(h, {
                      icon: Check,
                      class: "h-3.5 w-3.5 text-green-600",
                    })
                  : undefined,
                isCorrect && !isSelected
                  ? Icon(h, {
                      icon: Circle,
                      class: "h-3.5 w-3.5 text-green-600",
                    })
                  : undefined,
                !isCorrect && isSelected
                  ? Icon(h, { icon: X, class: "h-3.5 w-3.5 text-red-600" })
                  : undefined
              )
            : undefined,
          h.span
            .class("w-8 shrink-0 text-center text-xl font-bold")
            .children(answer.toUpperCase()),
          h.span.class("flex-1 leading-snug").children(
            answerContent.text,
            answerContent.imageId === undefined
              ? undefined
              : MediaImage(h, {
                  key: `${answer}-${answerContent.imageId}`,
                  props: {
                    imageId: answerContent.imageId,
                    alt: "",
                    class:
                      "border-border bg-muted/30 mt-2 block max-h-48 w-auto max-w-full rounded-lg border object-contain",
                  },
                })
          )
        );
    })
  );

  return h.div
    .class(
      "flex min-h-[calc(100svh-3.5rem)] flex-col md:min-h-[calc(100svh-4.5rem)]"
    )
    .children(
      h.div
        .class("flex flex-1 flex-col")
        .style({ viewTransitionName: "question-card" })
        .children(
          Card(h, {
            class:
              "mb-0 overflow-hidden rounded-none border-x-0 md:mb-4 md:rounded-xl md:border-x",
          }).children(
            hasImage
              ? h.div.class("flex flex-col lg:flex-row").children(
                  h.div
                    .class(
                      "bg-muted flex items-center justify-center p-6 lg:w-1/2 lg:rounded-l-xl"
                    )
                    .children(
                      questionContent.imageId === undefined
                        ? Image(h, {
                            src: `/img/${categoria}/${question.i ?? 0}.jpg`,
                            alt: "Question",
                            class: "max-h-72 object-contain",
                          })
                        : MediaImage(h, {
                            key: `question-image-${questionContent.imageId}`,
                            props: {
                              imageId: questionContent.imageId,
                              alt: "Question",
                              class: "max-h-72 object-contain",
                            },
                          })
                    ),
                  h.div
                    .class("lg:w-1/2")
                    .children(
                      CardContent(h, { class: "space-y-4 p-4" }).children(
                        h.p
                          .class("text-lg leading-relaxed font-semibold")
                          .children(questionContent.text),
                        answers
                      )
                    )
                )
              : CardContent(h, { class: "space-y-4 p-4" }).children(
                  h.p
                    .class("text-lg leading-relaxed font-semibold")
                    .children(questionContent.text),
                  answers
                )
          ),
          h.div.class("min-h-24 flex-1")
        ),
      h.div
        .class(
          "bg-background/95 fixed inset-x-0 bottom-0 z-50 border-t px-3 pt-3 backdrop-blur-sm md:sticky md:inset-x-auto md:-mx-4 md:px-6"
        )
        .style({
          viewTransitionName: "action-bar",
          paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
          paddingRight: "max(0.75rem, env(safe-area-inset-right))",
          paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
        })
        .children(
          h.div.class("mx-auto max-w-2xl").children(
            checked
              ? Button(h, {
                  class: actionButtonClass,
                  onPress: options.onNext,
                }).children(
                  options.nextLabel,
                  Icon(h, { icon: ArrowRight, class: "ml-2 h-5 w-5" })
                )
              : Button(h, {
                  class: actionButtonClass,
                  props: { disabled: selected.length === 0 },
                  onPress: options.onVerify,
                }).children(options.checkLabel)
          )
        )
    );
};
