import "fake-indexeddb/auto";
import { assert, it } from "@effect/vitest";
import { Effect, Stream } from "effect";
import type { MergeableStore } from "tinybase";
import { afterEach, beforeEach, describe, vi } from "vite-plus/test";

import { UserData } from "@/app/services/user-data";
import type { UserDataShape } from "@/app/services/user-data";
import { customQuestionsSnapshot } from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { createMediaStore } from "@/lib/db/media";
import { progressSnapshot, recordAnswer } from "@/lib/db/progress";
import type { QuizProgress } from "@/lib/db/progress";
import { createUserStore, userStore } from "@/lib/db/store";
import type { CustomQuestionDraft, MediaId } from "@/lib/db/types";
import { parseQuestionSetZip } from "@/lib/db/zip";

const withUserData = <A, E, R>(
  store: MergeableStore,
  body: (service: UserDataShape) => Effect.Effect<A, E, R>
): Effect.Effect<A, E, Exclude<R, UserData>> =>
  Effect.gen(function* loadsUserData() {
    const service = yield* UserData;
    return yield* body(service);
  }).pipe(Effect.provide(UserData.layerFor(store)));

const draft = (
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: { text: { ro: "Intrebare" } },
  ans: {
    a: { text: { ro: "Raspuns A" } },
    b: { text: { ro: "Raspuns B" } },
  },
  ...overrides,
});

const emptyProgress: QuizProgress = { corecte: [], gresite: [] };

const createObjectURL = vi.fn<() => string>();
const revokeObjectURL = vi.fn<(url: string) => void>();

const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

const installObjectUrls = (): void => {
  createObjectURL.mockReset();
  revokeObjectURL.mockReset();
  createObjectURL.mockReturnValue("blob:user-data-test");
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revokeObjectURL,
    configurable: true,
    writable: true,
  });
};

const restoreObjectUrls = (): void => {
  if (originalCreate === undefined) {
    Reflect.deleteProperty(URL, "createObjectURL");
  } else {
    Object.defineProperty(URL, "createObjectURL", originalCreate);
  }
  if (originalRevoke === undefined) {
    Reflect.deleteProperty(URL, "revokeObjectURL");
  } else {
    Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
  }
};

describe("UserData reads", () => {
  it.effect("emits the current progress as soon as a subscriber starts", () => {
    const store = createUserStore();
    recordAnswer("a-1", true, store);

    return withUserData(store, (service) =>
      Effect.gen(function* subscribesToProgress() {
        const seen = yield* service.progress.pipe(
          Stream.take(1),
          Stream.runCollect
        );

        assert.deepStrictEqual(seen, [{ corecte: ["a-1"], gresite: [] }]);
      })
    );
  });

  it.effect("emits a progress change written after it subscribed", () => {
    const store = createUserStore();

    return withUserData(store, (service) =>
      Effect.gen(function* readsProgressChange() {
        const seen: QuizProgress[] = [];

        yield* service.progress.pipe(
          Stream.tap((progress) => {
            seen.push(progress);
            if (seen.length === 1) {
              recordAnswer("a-2", false, store);
            }
            return Effect.void;
          }),
          Stream.take(2),
          Stream.runDrain
        );

        assert.deepStrictEqual(seen, [
          emptyProgress,
          { corecte: [], gresite: ["a-2"] },
        ]);
      })
    );
  });

  it.effect(
    "removes its TinyBase listener when the subscription closes",
    () => {
      const store = createUserStore();
      progressSnapshot(store);

      return withUserData(store, (service) =>
        Effect.gen(function* closesProgressListener() {
          assert.strictEqual(store.getListenerStats().table, 1);

          yield* service.progress.pipe(
            Stream.tap(() =>
              Effect.sync(() => {
                assert.strictEqual(store.getListenerStats().table, 2);
              })
            ),
            Stream.take(1),
            Stream.runDrain
          );

          assert.strictEqual(store.getListenerStats().table, 1);

          recordAnswer("a-3", true, store);
          assert.strictEqual(store.getListenerStats().table, 1);
        })
      );
    }
  );

  it.effect("shares one TinyBase listener between two subscribers", () => {
    const store = createUserStore();
    progressSnapshot(store);

    return withUserData(store, (service) =>
      Effect.gen(function* sharesProgressListener() {
        assert.strictEqual(store.getListenerStats().table, 1);
        const first: QuizProgress[] = [];
        const second: QuizProgress[] = [];
        let wrote = false;

        const answerWhenBothRead = () => {
          assert.strictEqual(store.getListenerStats().table, 2);
          if (wrote || first.length === 0 || second.length === 0) {
            return;
          }
          wrote = true;
          recordAnswer("a-4", true, store);
        };

        yield* Stream.merge(
          service.progress.pipe(
            Stream.tap((progress) =>
              Effect.sync(() => {
                first.push(progress);
                answerWhenBothRead();
              })
            ),
            Stream.take(2)
          ),
          service.progress.pipe(
            Stream.tap((progress) =>
              Effect.sync(() => {
                second.push(progress);
                answerWhenBothRead();
              })
            ),
            Stream.take(2)
          )
        ).pipe(Stream.runDrain);

        assert.strictEqual(store.getListenerStats().table, 1);
        assert.deepStrictEqual(first, [
          emptyProgress,
          { corecte: ["a-4"], gresite: [] },
        ]);
        assert.deepStrictEqual(second, [
          emptyProgress,
          { corecte: ["a-4"], gresite: [] },
        ]);
      })
    );
  });

  it.effect("emits a write merged from another store", () => {
    const store = createUserStore();
    const remote = createUserStore();
    recordAnswer("a-5", true, remote);

    return withUserData(store, (service) =>
      Effect.gen(function* readsMergedWrite() {
        const seen: QuizProgress[] = [];

        yield* service.progress.pipe(
          Stream.tap((progress) => {
            seen.push(progress);
            if (seen.length === 1) {
              store.merge(remote);
            }
            return Effect.void;
          }),
          Stream.take(2),
          Stream.runDrain
        );

        assert.deepStrictEqual(seen, [
          emptyProgress,
          { corecte: ["a-5"], gresite: [] },
        ]);
      })
    );
  });

  it.effect("emits the current custom questions and later writes", () => {
    const store = createUserStore();

    return withUserData(store, (service) =>
      Effect.gen(function* readsCustomQuestions() {
        const seen: (readonly StoredCustomQuestion[])[] = [];

        yield* service.customQuestions.pipe(
          Stream.tap((questions) => {
            seen.push(questions);
            return seen.length === 1
              ? service.saveCustomQuestion(draft())
              : Effect.void;
          }),
          Stream.take(2),
          Stream.runDrain
        );

        assert.strictEqual(seen.length, 2);
        assert.deepStrictEqual(seen[0], []);
        assert.deepStrictEqual(
          seen[1].map((question) => question.categoria),
          ["a"]
        );
      })
    );
  });

  describe("mediaUrl", () => {
    beforeEach(installObjectUrls);

    afterEach(() => {
      restoreObjectUrls();
      vi.restoreAllMocks();
    });

    it.effect(
      "creates the object URL at subscribe and revokes it at close",
      () => {
        const store = createUserStore();

        return withUserData(store, (service) =>
          Effect.gen(function* readsMediaUrl() {
            const blob = new Blob([Uint8Array.from([137, 80, 78, 71])], {
              type: "image/png",
            });
            const id = yield* Effect.promise(() =>
              createMediaStore(store).put(blob)
            );

            const urls = yield* service
              .mediaUrl(id)
              .pipe(Stream.take(1), Stream.runCollect);

            assert.deepStrictEqual(urls, ["blob:user-data-test"]);
            assert.deepStrictEqual(revokeObjectURL.mock.calls, [
              ["blob:user-data-test"],
            ]);
          })
        );
      }
    );

    it.effect("emits undefined when no media is stored for the id", () => {
      const store = createUserStore();

      return withUserData(store, (service) =>
        Effect.gen(function* readsMissingMedia() {
          const urls = yield* service
            .mediaUrl("missing-media-id" as MediaId)
            .pipe(Stream.take(1), Stream.runCollect);

          assert.deepStrictEqual(urls, [undefined]);
          assert.strictEqual(createObjectURL.mock.calls.length, 0);
        })
      );
    });
  });
});

describe("UserData writes", () => {
  it.effect("records answers and resets one category", () => {
    const store = createUserStore();

    return withUserData(store, (service) =>
      Effect.gen(function* writesProgress() {
        yield* service.recordAnswer({ id: "a-1", correct: true });
        yield* service.recordAnswer({ id: "b-1", correct: false });

        assert.deepStrictEqual(progressSnapshot(store), {
          corecte: ["a-1"],
          gresite: ["b-1"],
        });

        yield* service.resetProgress("a");

        assert.deepStrictEqual(progressSnapshot(store), {
          corecte: [],
          gresite: ["b-1"],
        });
      })
    );
  });

  it.effect("saves, updates and deletes one custom question", () => {
    const store = createUserStore();

    return withUserData(store, (service) =>
      Effect.gen(function* writesCustomQuestion() {
        const created = yield* service.saveCustomQuestion(draft());
        assert.deepStrictEqual(
          customQuestionsSnapshot(store).map((question) => question.id),
          [created.id]
        );

        const edited = yield* service.saveCustomQuestion(
          draft({ id: created.id, q: { text: { ro: "Editata" } } })
        );
        assert.strictEqual(edited.id, created.id);
        assert.strictEqual(customQuestionsSnapshot(store).length, 1);
        assert.strictEqual(
          customQuestionsSnapshot(store)[0].content.ro?.q.text,
          "Editata"
        );

        yield* service.deleteCustomQuestion(created.id);
        assert.deepStrictEqual(customQuestionsSnapshot(store), []);
      })
    );
  });

  it.effect(
    "writes media rows into the injected store, not the global store",
    () => {
      const store = createUserStore();
      const global = userStore();
      const image = new Blob([Uint8Array.from([137, 80, 78, 71])], {
        type: "image/png",
      });

      return withUserData(store, (service) =>
        Effect.gen(function* savesImageWithQuestion() {
          yield* service.saveCustomQuestion(
            draft({ q: { text: { ro: "Cu imagine" }, image } })
          );

          const [question] = customQuestionsSnapshot(store);
          const imageId = question?.content.ro?.q.imageId;

          assert.isDefined(imageId);
          assert.isTrue(store.hasRow("media", imageId!));
          assert.isFalse(global.hasRow("media", imageId!));
        })
      );
    }
  );

  it.effect("imports a set and exports the same questions back", () => {
    const store = createUserStore();

    return withUserData(store, (service) =>
      Effect.gen(function* transfersSet() {
        const imported = yield* service.importSet([
          draft(),
          draft({
            categoria: "b",
            correct: ["b"],
            q: { text: { ro: "A doua" } },
          }),
        ]);
        assert.strictEqual(imported, 2);

        const blob = yield* service.exportSet();
        const archive = yield* Effect.promise(() => blob.arrayBuffer());
        const { drafts } = parseQuestionSetZip(new Uint8Array(archive));

        assert.deepStrictEqual(
          drafts.map((entry) => entry.categoria).toSorted(),
          ["a", "b"]
        );
      })
    );
  });
});
