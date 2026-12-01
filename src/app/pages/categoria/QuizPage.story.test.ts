import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import type { Catego } from "@/lib/quiz-types";

import { QuizPage, QuizPageMessage, RecordQuizAnswer } from "./QuizPage.ts";

const initialModel = {
  language: "ro" as const,
  customQuestions: [],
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
      const story = yield* Story.make(QuizPage, {
        location: { _tag: "Question", categoria: "a", nr: 0 },
      });

      story.given(initialModel, { categoria: corpus });

      story.send(QuizPageMessage.ToggledAnswer({ key: "a" }));
      assert.deepStrictEqual(story.model.selected, ["a"]);

      story.send(QuizPageMessage.ToggledAnswer({ key: "b" }));
      assert.deepStrictEqual(story.model.selected, ["a", "b"]);

      story.send(QuizPageMessage.ToggledAnswer({ key: "a" }));
      assert.deepStrictEqual(story.model.selected, ["b"]);

      story
        .send(QuizPageMessage.RequestedVerify())
        .expectExact(RecordQuizAnswer.make({ id: "a-1", correct: false }));

      assert.isTrue(story.model.checked);
      assert.deepStrictEqual(story.subscriptions, [
        "language",
        "customQuestions",
      ]);

      story.resolve(RecordQuizAnswer, Component.noop);

      story.send(QuizPageMessage.ToggledAnswer({ key: "a" }));
      assert.deepStrictEqual(story.model.selected, ["b"]);
    }).pipe(Effect.scoped)
  );
});
