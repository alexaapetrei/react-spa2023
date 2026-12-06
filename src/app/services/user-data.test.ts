import "fake-indexeddb/auto";
import { assert, it } from "@effect/vitest";
import { Effect, Stream } from "effect";
import type { MergeableStore } from "tinybase";
import { afterEach, beforeEach, describe, vi } from "vite-plus/test";

import type { Categories } from "@/app/queries/Categories";
import type { CategoryCountsQuery } from "@/app/queries/CategoryCounts";
import type { CustomQuestions } from "@/app/queries/CustomQuestions";
import type { LastCategory } from "@/app/queries/LastCategory";
import type { Progress } from "@/app/queries/Progress";
import type { QuestionEdits } from "@/app/queries/QuestionEdits";
import { UserData } from "@/app/services/user-data";
import type { UserDataShape } from "@/app/services/user-data";
import { categoriesSnapshot } from "@/lib/db/categories";
import { addCategory } from "@/lib/db/category-write";
import {
  customQuestionsSnapshot,
  addCustomQuestion,
} from "@/lib/db/custom-questions";
import { hideCategory } from "@/lib/db/hidden-categories";
import { mediaIdFromHash } from "@/lib/db/keys";
import { createMediaStore } from "@/lib/db/media";
import { progressSnapshot } from "@/lib/db/progress";
import { questionEditsSnapshot } from "@/lib/db/question-edits";
import { createUserStore, userStore } from "@/lib/db/store";
import type { CustomQuestionDraft } from "@/lib/db/types";
import { parseQuestionSetZip } from "@/lib/db/zip";

const withUserData = <A, E, R>(
  store: MergeableStore,
  body: (service: UserDataShape) => Effect.Effect<A, E, R>
): Effect.Effect<
  A,
  E,
  Exclude<
    R,
    | UserData
    | Progress
    | CustomQuestions
    | Categories
    | CategoryCountsQuery
    | LastCategory
    | QuestionEdits
  >
> =>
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
            const nodeBuffer = yield* Effect.promise(
              async () =>
                await vi.importActual<{ Blob: typeof Blob }>("node:buffer")
            );
            vi.stubGlobal("Blob", nodeBuffer.Blob);
            const blob = new Blob([Uint8Array.from([137, 80, 78, 71])], {
              type: "image/png",
            });
            const id = yield* Effect.promise(
              async () => await createMediaStore(store).put(blob)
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
            .mediaUrl(mediaIdFromHash("missing-media-id"))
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
          assert.isTrue(store.hasRow("media", imageId));
          assert.isFalse(global.hasRow("media", imageId));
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
        const archive = yield* Effect.promise(
          async () => await blob.arrayBuffer()
        );
        const { drafts } = parseQuestionSetZip(new Uint8Array(archive));

        assert.deepStrictEqual(
          drafts.map((entry) => entry.categoria).toSorted(),
          ["a", "b"]
        );
      })
    );
  });

  it.effect("exports built-in question edits", () => {
    const store = createUserStore();

    return withUserData(store, (service) =>
      Effect.gen(function* exportsEdits() {
        yield* service.saveQuestionEdit(
          draft({
            id: "b-1",
            categoria: "b",
            primaryLang: "ro",
            q: { text: { ro: "Întrebare editată" } },
            ans: {
              a: { text: { ro: "Da" } },
              b: { text: { ro: "Nu" } },
            },
          })
        );

        const blob = yield* service.exportSet();
        const archive = yield* Effect.promise(
          async () => await blob.arrayBuffer()
        );
        const { builtins } = parseQuestionSetZip(new Uint8Array(archive));
        const edited = builtins.find((builtin) => builtin.id === "b-1");

        assert.strictEqual(edited?.categoria, "b");
        assert.strictEqual(
          edited?.languages.ro?.q.text.ro,
          "Întrebare editată"
        );
      })
    );
  });

  it.effect("exports only custom content for the custom scope", () => {
    const store = createUserStore();
    const category = addCategory({ ro: "Doar a mea" }, store);

    return withUserData(store, (service) =>
      Effect.gen(function* exportsCustomContent() {
        yield* Effect.promise(
          async () =>
            await addCustomQuestion(
              draft({
                categoria: category.id,
                q: { text: { ro: "Întrebarea mea" } },
              }),
              store
            )
        );
        yield* service.saveQuestionEdit(
          draft({
            id: "b-1",
            categoria: "b",
            q: { text: { ro: "Editat" } },
          })
        );

        const blob = yield* service.exportSet({ scope: "custom" });
        const archive = yield* Effect.promise(
          async () => await blob.arrayBuffer()
        );
        const parsed = parseQuestionSetZip(new Uint8Array(archive));

        assert.strictEqual(parsed.drafts.length, 1);
        assert.strictEqual(parsed.builtins.length, 0);
        assert.deepStrictEqual(
          parsed.categories.map((entry) => entry.id),
          [category.id]
        );
      })
    );
  });

  it.effect("excludes hidden built-in categories from export", () => {
    const store = createUserStore();

    return withUserData(store, (service) =>
      Effect.gen(function* exportsVisibleContent() {
        yield* Effect.promise(
          async () =>
            await addCustomQuestion(
              draft({
                categoria: "a",
                q: { text: { ro: "Întrebare ascunsă" } },
              }),
              store
            )
        );
        hideCategory("a", store);

        const blob = yield* service.exportSet();
        const archive = yield* Effect.promise(
          async () => await blob.arrayBuffer()
        );
        const parsed = parseQuestionSetZip(new Uint8Array(archive));

        assert.isAbove(parsed.builtins.length, 0);
        assert.isFalse(
          parsed.builtins.some((builtin) => builtin.categoria === "a")
        );
        assert.isFalse(
          parsed.categories.some((category) => category.id === "a")
        );
        assert.isFalse(
          parsed.drafts.some((question) => question.categoria === "a")
        );
      })
    );
  });

  it.effect("round-trips built-in edits through export and import", () => {
    const source = createUserStore();
    const target = createUserStore();

    return Effect.gen(function* transfersEdits() {
      const parsed = yield* withUserData(source, (service) =>
        Effect.gen(function* writesAndExports() {
          yield* service.saveQuestionEdit(
            draft({
              id: "b-1",
              categoria: "b",
              q: { text: { ro: "Editat" } },
            })
          );
          const blob = yield* service.exportSet();
          const archive = yield* Effect.promise(
            async () => await blob.arrayBuffer()
          );
          return parseQuestionSetZip(new Uint8Array(archive));
        })
      );

      yield* withUserData(target, (service) =>
        service.importSet({ set: parsed, language: "ro" })
      );

      const [edit] = questionEditsSnapshot(target);
      assert.strictEqual(edit?.id, "b-1");
      assert.strictEqual(edit?.content.ro?.q.text, "Editat");
    });
  });

  it.effect(
    "round-trips custom categories and primary languages through export and import",
    () => {
      const source = createUserStore();
      const target = createUserStore();
      const category = addCategory(
        { ro: "Legislație nouă", en: "New legislation" },
        source
      );

      return Effect.gen(function* transfersCustomCategory() {
        const parsed = yield* withUserData(source, (service) =>
          Effect.gen(function* writesAndExports() {
            yield* service.saveCustomQuestion(
              draft({
                categoria: category.id,
                primaryLang: "en",
                q: { text: { en: "What is the speed limit?" } },
                ans: {
                  a: { text: { en: "50 km/h" } },
                  b: { text: { en: "90 km/h" } },
                },
              })
            );
            const blob = yield* service.exportSet();
            const archive = yield* Effect.promise(
              async () => await blob.arrayBuffer()
            );
            return parseQuestionSetZip(new Uint8Array(archive));
          })
        );

        assert.strictEqual(parsed.version, 3);
        assert.deepStrictEqual(
          parsed.categories.find((entry) => entry.id === category.id),
          {
            id: category.id,
            labels: { ro: "Legislație nouă", en: "New legislation" },
          }
        );

        const result = yield* withUserData(target, (targetService) =>
          targetService.importSet({ set: parsed, language: "ro" })
        );
        assert.deepStrictEqual(result, {
          imported: 1,
          restored: 0,
          edits: 0,
          categories: 1,
        });
        assert.deepStrictEqual(
          categoriesSnapshot(target).find((entry) => entry.id === category.id)
            ?.labels,
          { ro: "Legislație nouă", en: "New legislation" }
        );
        const [question] = customQuestionsSnapshot(target);
        assert.strictEqual(question?.categoria, category.id);
        assert.strictEqual(question?.primaryLang, "en");
        assert.strictEqual(
          question?.content.en?.q.text,
          "What is the speed limit?"
        );
      });
    }
  );
});
