import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Check, X, Circle } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { recordAnswer } from "@/lib/db/progress";
import type { MediaId } from "@/lib/db/types";
import type { Category, QuizContent } from "@/lib/quiz-types";

import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import Image from "./ui/image";
import { MediaImage } from "./ui/stored-image";

interface TestViewProps {
  chosen: Category;
  categoria: string;
  next: number;
  isRetake: boolean;
}

interface ContentParts {
  text: string;
  imageId?: MediaId | undefined;
}

const scrollToTop = () => window.scrollTo({ top: 0, behavior: "instant" });

const contentParts = (content: QuizContent): ContentParts => {
  if (typeof content === "string") {
    return { text: content };
  }
  return {
    text: Object.values(content.text)[0] ?? "",
    imageId: content.imageId,
  };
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

export const TestView = ({
  chosen,
  categoria,
  next,
  isRetake,
}: TestViewProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [active, setActive] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const questionContent = contentParts(chosen.q);
  const hasImage = questionContent.imageId !== undefined || (chosen.i || 0) > 0;
  const correctKeys = chosen.v.replaceAll(",", "").split("");
  const actionButtonClass =
    "h-12 w-full text-base bg-green-50 text-green-950 hover:bg-green-100 dark:bg-green-900 dark:text-green-50 dark:hover:bg-green-800 dark:disabled:bg-neutral-800/60 dark:disabled:text-neutral-300";

  const handleCheck = () => {
    setChecked(true);
    // `chosen.v` is a *set* of correct keys ("ab", "abc"), and the order the
    // user picks them in is arbitrary — compare as sets, not strings.
    // (Comparing `active.toString()` yielded "a,b" and could never equal "ab",
    // which silently made every multi-answer question unanswerable.)
    const isCorrect =
      active.length === correctKeys.length &&
      active.every((key) => correctKeys.includes(key));
    recordAnswer(chosen.id, isCorrect);
  };

  const handleNext = () => {
    setChecked(false);
    setActive([]);
    void navigate({
      to: isRetake ? "/retake/$categoria/$nr" : "/categoria/$categoria/$nr",
      params: { categoria, nr: String(next) },
      viewTransition: true,
    }).then(scrollToTop);
  };

  const Answers = (
    <div className="space-y-3">
      {Object.keys(chosen.ans).map((answer: string) => {
        const isCorrect = correctKeys.includes(answer);
        const answerContent = contentParts(chosen.ans[answer]);
        const isSelected = active.includes(answer);

        // Four post-check states:
        // hit    = correct + selected  → green filled
        // missed = correct + not selected → green border, no fill
        // wrong  = incorrect + selected  → red filled
        // irrelevant = incorrect + not selected → dimmed
        const stateClass = answerStateClass(checked, isCorrect, isSelected);

        return (
          <button
            key={answer}
            type="button"
            onClick={() =>
              !checked &&
              setActive((prev) =>
                prev.includes(answer)
                  ? prev.filter((a) => a !== answer)
                  : [...prev, answer]
              )
            }
            disabled={checked}
            aria-pressed={isSelected}
            className={`relative flex w-full items-center gap-4 rounded-xl border-2 px-4 py-4 text-left transition-colors ${stateClass}`}
          >
            {/* icon badge — absolute over the top-left corner of the letter box, 2px inset */}
            {checked && (isCorrect || isSelected) && (
              <span className="absolute top-0.5 left-0.5">
                {isCorrect && isSelected && (
                  <Check className="h-3.5 w-3.5 text-green-600" />
                )}
                {isCorrect && !isSelected && (
                  <Circle className="h-3.5 w-3.5 text-green-600" />
                )}
                {!isCorrect && isSelected && (
                  <X className="h-3.5 w-3.5 text-red-600" />
                )}
              </span>
            )}
            <span className="w-8 shrink-0 text-center text-xl font-bold">
              {answer.toUpperCase()}
            </span>
            <span className="flex-1 leading-snug">
              {answerContent.text}
              {answerContent.imageId !== undefined && (
                <MediaImage
                  imageId={answerContent.imageId}
                  alt=""
                  className="border-border bg-muted/30 mt-2 block max-h-48 w-auto max-w-full rounded-lg border object-contain"
                />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-[calc(100svh-3.5rem)] flex-col md:min-h-[calc(100svh-4.5rem)]">
      {/*
        question-card: named view transition — slides left when advancing.
        Category + question number are now in the navbar, so this wrapper
        is purely the content card.
      */}
      <div
        className="flex flex-1 flex-col"
        style={{ viewTransitionName: "question-card" }}
      >
        {/* rounded-none on mobile so the card bleeds to the screen edges,
            rounded-xl on md+ where the container has side padding */}
        <Card className="mb-0 overflow-hidden rounded-none border-x-0 md:mb-4 md:rounded-xl md:border-x">
          {hasImage ? (
            <div className="flex flex-col lg:flex-row">
              <div className="bg-muted flex items-center justify-center p-6 lg:w-1/2 lg:rounded-l-xl">
                {questionContent.imageId === undefined ? (
                  <Image
                    src={`/img/${categoria}/${chosen.i}.jpg`}
                    alt="Question"
                    className="max-h-72 object-contain"
                  />
                ) : (
                  <MediaImage
                    imageId={questionContent.imageId}
                    alt="Question"
                    className="max-h-72 object-contain"
                  />
                )}
              </div>
              <div className="lg:w-1/2">
                <CardContent className="space-y-4 p-4">
                  <p className="text-lg leading-relaxed font-semibold">
                    {questionContent.text}
                  </p>
                  {Answers}
                </CardContent>
              </div>
            </div>
          ) : (
            <CardContent className="space-y-4 p-4">
              <p className="text-lg leading-relaxed font-semibold">
                {questionContent.text}
              </p>
              {Answers}
            </CardContent>
          )}
        </Card>

        {/* Fill short pages; leave a small scroll buffer on long ones. */}
        <div className="min-h-24 flex-1" />
      </div>

      {/*
        action-bar: named view transition with animation:none in CSS.
        Stays locked in position while the card slides — no flicker.
        Sticky positioning keeps the bar constrained to the question column,
        which naturally excludes both desktop sidebars and remains full-width
        on mobile where the sidebars become overlays.
        Safe-area padding clears the iPhone home indicator.
      */}
      <div
        className="bg-background/95 fixed inset-x-0 bottom-0 z-50 border-t px-3 pt-3 backdrop-blur-sm md:sticky md:inset-x-auto md:-mx-4 md:px-6"
        style={{
          viewTransitionName: "action-bar",
          paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
          paddingRight: "max(0.75rem, env(safe-area-inset-right))",
          paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
        }}
      >
        <div className="mx-auto max-w-2xl">
          {checked ? (
            <Button onClick={handleNext} className={actionButtonClass}>
              {t("test.next")}
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          ) : (
            <Button
              onClick={handleCheck}
              disabled={active.length === 0}
              className={actionButtonClass}
            >
              {t("test.check")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
