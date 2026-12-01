import { Story } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import { SearchPageMessage, SearchPageNoDeps } from "./SearchPage.ts";

describe("SearchPage state", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("keeps the query, language and revision together", () =>
    Effect.gen(function* evolvesTheModel() {
      const story = yield* Story.make(SearchPageNoDeps, {});

      story.given({ language: "ro", query: "", revision: 0 });

      assert.deepStrictEqual(story.subscriptions, [
        "language",
        "customQuestions",
      ]);

      story.send(SearchPageMessage.ChangedQuery({ query: "roundabout" }));
      story.keepPending("search");
      assert.deepStrictEqual(story.model, {
        language: "ro",
        query: "roundabout",
        revision: 0,
      });

      story.send(SearchPageMessage.ChangedCustomQuestions());
      story.keepPending("search");
      assert.deepStrictEqual(story.model, {
        language: "ro",
        query: "roundabout",
        revision: 1,
      });

      story.send(SearchPageMessage.ChangedLanguage({ language: "en" }));
      story.keepPending("search");
      assert.deepStrictEqual(story.model, {
        language: "en",
        query: "roundabout",
        revision: 1,
      });
    }).pipe(Effect.scoped)
  );
});
