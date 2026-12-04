import { Router } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { beforeEach, describe } from "vite-plus/test";

import { AppRoute } from "@/app/routes.ts";

import { SearchPageMessage, SearchPageNoDeps } from "./SearchPage.ts";

const props = (q: string) => ({
  route: AppRoute.Search({ search: { q } }),
});

describe("SearchPage state", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("starts from the search text in the URL", () =>
    Effect.gen(function* seedsTheQuery() {
      const story = yield* Story.make(SearchPageNoDeps, props("roundabout"));

      assert.strictEqual(story.model.query, "roundabout");
      story.keepPending("search");
      story.keepPending("customQuestions");
      story.keepPending("categories");
    }).pipe(Effect.scoped)
  );

  it.effect("keeps the query, language and revision together", () =>
    Effect.gen(function* evolvesTheModel() {
      const story = yield* Story.make(SearchPageNoDeps, props(""));

      story.given({ language: "ro", query: "", revision: 0 });
      story.keepPending("customQuestions");
      story.keepPending("categories");

      assert.deepStrictEqual(story.subscriptions, ["language"]);

      story.send(SearchPageMessage.ChangedQuery({ query: "roundabout" }));
      story.resolve(Router.PatchSearch, "navigated");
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
