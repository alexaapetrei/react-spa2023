import type { Html } from "@effect/ui/html";
import { ArrowRight, Check, Circle, X } from "@lucide/icons";
import { cn } from "cn";

import { StoredMediaImage } from "@/app/components/StoredMediaImage.ts";
import { Button } from "@/app/ui/button.ts";
import { Card, CardContent } from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Image } from "@/app/ui/image.ts";
import { builtinAssetOf, builtinAssetPath } from "@/lib/db/builtin-corpus.ts";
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

const answerStateOf = (
  checked: boolean,
  isCorrect: boolean,
  isSelected: boolean
): string => {
  if (!checked) {
    return "idle";
  }
  if (isCorrect && isSelected) {
    return "correct-selected";
  }
  if (isCorrect) {
    return "correct";
  }
  return isSelected ? "wrong" : "muted";
};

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
  const storedImageId = questionContent.imageId;
  const builtinAsset = builtinAssetOf(question, categoria);
  const hasImage = storedImageId !== undefined || builtinAsset !== undefined;
  const correctKeys = correctKeysOf(question);
  const storedImage =
    storedImageId === undefined
      ? undefined
      : StoredMediaImage(h, {
          key: `question-image-${storedImageId}`,
          props: {
            imageId: storedImageId,
            alt: "Question",
            class: "max-h-72 object-contain",
          },
        });
  const builtinImage =
    builtinAsset === undefined
      ? undefined
      : Image(h, {
          src: builtinAssetPath(builtinAsset),
          alt: "Question",
          class: "max-h-72 object-contain",
        });

  const answers = h.div.class("space-y-3").children(
    ...Object.keys(question.ans).map((answer) => {
      const isCorrect = correctKeys.includes(answer);
      const answerContent = contentParts(question.ans[answer]);
      const isSelected = selected.includes(answer);
      const stateClass = answerStateClass(checked, isCorrect, isSelected);
      const answerState = answerStateOf(checked, isCorrect, isSelected);
      const marker = checked && (isCorrect || isSelected);

      return h.button
        .class(cn(answerClass, stateClass))
        .attr("data-answer-state", answerState)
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
              : StoredMediaImage(h, {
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
              "@container/card mb-0 overflow-hidden rounded-none border-x-0 md:mb-4 md:rounded-xl md:border-x",
          }).children(
            hasImage
              ? h.div
                  .class("flex flex-col @xl/card:flex-row")
                  .children(
                    h.div
                      .class(
                        "bg-muted flex items-center justify-center p-6 @xl/card:w-1/2 @xl/card:rounded-l-xl"
                      )
                      .children(storedImage ?? builtinImage),
                    h.div
                      .class("min-w-0 @xl/card:w-1/2")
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
