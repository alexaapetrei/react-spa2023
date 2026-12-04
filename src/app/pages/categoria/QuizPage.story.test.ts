import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import {
  QuestionRun,
  QuestionRunMessage,
} from "@/app/components/QuestionRun.ts";
import { RecordQuizAnswer } from "@/app/components/RecordQuizAnswer.ts";
import type { Catego } from "@/lib/quiz-types";

const initialModel = {
  language: "ro" as const,
  selected: [],
  checked: false,
};

const corpus: Catego = {
  a: [
    {
      id: "a-1",
      q: "First question",
      ans: { a: "Right one", b: "Wrong one" },
      v: "a",
    },
  ],
};

describe("QuizPage state", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("toggles a selection until it is verified", () =>
    Effect.gen(function* togglesSelection() {
      const story = yield* Story.make(QuestionRun, {
        kind: "quiz",
        location: { _tag: "Question", categoria: "a", nr: 0 },
      });

      story.given(initialModel, { categoria: corpus });
      story.keepPending("customQuestions");
      story.keepPending("questionEdits");
      story.keepPending("categories");

      story.send(QuestionRunMessage.ToggledAnswer({ key: "a" }));
      assert.deepStrictEqual(story.model.selected, ["a"]);

      story.send(QuestionRunMessage.ToggledAnswer({ key: "b" }));
      assert.deepStrictEqual(story.model.selected, ["a", "b"]);

      story.send(QuestionRunMessage.ToggledAnswer({ key: "a" }));
      assert.deepStrictEqual(story.model.selected, ["b"]);

      story
        .send(QuestionRunMessage.RequestedVerify())
        .expectExact(RecordQuizAnswer.make({ id: "a-1", correct: false }));

      assert.isTrue(story.model.checked);
      assert.deepStrictEqual(story.subscriptions, ["language"]);

      story.resolve(RecordQuizAnswer, Component.noop);

      story.send(QuestionRunMessage.ToggledAnswer({ key: "a" }));
      assert.deepStrictEqual(story.model.selected, ["b"]);
    }).pipe(Effect.scoped)
  );
});
