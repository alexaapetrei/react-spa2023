import { Query } from "@effect/ui";
import { HtmlLocator, HtmlPlay, TestFiles } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Exit, Layer } from "effect";
import { strToU8, zipSync } from "fflate";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe, vi } from "vite-plus/test";

import { I18n, createI18n, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { categoriesSnapshot, hiddenCategoryIds } from "@/lib/db/categories";
import { addCategory } from "@/lib/db/category-write";
import { draftFromStored } from "@/lib/db/custom-question-codec";
import {
  addCustomQuestion,
  customQuestionsSnapshot,
} from "@/lib/db/custom-questions";
import { hideCategory } from "@/lib/db/hidden-categories";
import { createUserStore } from "@/lib/db/store";
import type { CustomQuestionDraft } from "@/lib/db/types";
import {
  buildQuestionSetZip,
  parseQuestionSetZip,
  QUESTION_SET_FORMAT,
} from "@/lib/db/zip";

import { ZipPanel } from "./ZipPanel.ts";

const PNG_QUESTION =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_ANSWER =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const bytesOfBase64 = (value: string): Uint8Array<ArrayBuffer> => {
  const decoded = atob(value);
  const bytes = new Uint8Array(decoded.length);
  for (const [index, character] of decoded.split("").entries()) {
    bytes[index] = character.codePointAt(0) ?? 0;
  }
  return bytes;
};

const imageOf = (value: string): Blob =>
  new Blob([bytesOfBase64(value)], { type: "image/png" });

const bytesOf = async (blob: Blob | undefined): Promise<readonly number[]> => {
  assert.ok(blob !== undefined);
  return [...new Uint8Array(await blob.arrayBuffer())];
};

const streamBlob = function streamBlob(this: Blob) {
  const bytes = this.arrayBuffer();
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    async start(controller) {
      controller.enqueue(new Uint8Array(await bytes));
      controller.close();
    },
  });
};

if (typeof Blob.prototype.stream !== "function") {
  Blob.prototype.stream = streamBlob;
}

const nodeBuffer = await vi.importActual<{
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
}>("node:buffer");

vi.stubGlobal("Blob", nodeBuffer.Blob);

const sleep = async (ms: number): Promise<void> => {
  // oxlint-disable-next-line promise/avoid-new
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
};

const waitFor = (
  check: () => Effect.Effect<void, unknown>
): Effect.Effect<void, unknown> =>
  Effect.gen(function* waitsForText() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const result = yield* Effect.exit(check());
      if (Exit.isSuccess(result)) {
        return;
      }
      yield* Effect.promise(async () => {
        await sleep(25);
      });
    }
    yield* check();
  });

const waitForDownloads = () =>
  Effect.gen(function* waitsForDownloads() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const files = yield* TestFiles.downloads;
      if (files.length > 0) {
        return files;
      }
      yield* Effect.promise(async () => {
        await sleep(20);
      });
    }
    return yield* TestFiles.downloads;
  });

const labels = () => ({
  import: translate("ro", "custom.import"),
  export: translate("ro", "custom.export"),
  exportCustom: translate("ro", "custom.exportCustom"),
  importError: translate("ro", "custom.importError"),
  imported: (count: number) => translate("ro", "custom.imported", { count }),
  restored: (count: number) =>
    translate("ro", "custom.importedRestored", { count }),
});

const layerFor = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    Query.layer(),
    TestFiles.layer
  ).pipe(Layer.provideMerge(TestHost.layer()));

const textDraft = (question = "Ce înseamnă semnul?"): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["b"],
  q: { text: { ro: question } },
  ans: {
    a: { text: { ro: "Oprire" } },
    b: { text: { ro: "Cedează trecerea" } },
  },
});

const imageDraft = (): CustomQuestionDraft => ({
  categoria: "a",
  correct: ["a"],
  q: {
    text: { ro: "Care este viteza maximă?", en: "What is the maximum speed?" },
    image: imageOf(PNG_QUESTION),
  },
  ans: {
    a: {
      text: { ro: "50 km/h", en: "50 km/h" },
      image: imageOf(PNG_ANSWER),
    },
    b: { text: { ro: "90 km/h", en: "90 km/h" } },
  },
});

const archiveOf = async (
  drafts: readonly CustomQuestionDraft[]
): Promise<File> => {
  const blob = await buildQuestionSetZip(drafts);
  return new File([await blob.arrayBuffer()], "question-set.zip", {
    type: "application/zip",
  });
};

describe(ZipPanel, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("enables export from built-in questions", () => {
    const store = createUserStore();
    return Effect.gen(function* gatesExport() {
      const label = labels();
      const play = yield* HtmlPlay.make(ZipPanel, {});
      const exportButton = HtmlLocator.role("button", { name: label.export });
      const customButton = HtmlLocator.role("button", {
        name: label.exportCustom,
      });

      yield* play.expect(exportButton).toHaveAttribute("disabled", false);
      yield* play.expect(customButton).toHaveAttribute("disabled", "");
    }).pipe(Effect.scoped, Effect.provide(layerFor(store)));
  });

  it.effect("exports only custom content from the custom export button", () => {
    const store = createUserStore();
    const category = addCategory({ ro: "Doar a mea" }, store);
    return Effect.gen(function* exportsCustomArchive() {
      const label = labels();
      yield* Effect.promise(
        async () =>
          await addCustomQuestion(
            { ...textDraft(), categoria: category.id },
            store
          )
      );

      const play = yield* HtmlPlay.make(ZipPanel, {});
      yield* play.click(
        HtmlLocator.role("button", { name: label.exportCustom })
      );
      const downloads = yield* waitForDownloads();
      const [archive] = downloads;
      const bytes = yield* Effect.promise(
        async () => await archive.arrayBuffer()
      );
      const parsed = parseQuestionSetZip(new Uint8Array(bytes));

      assert.strictEqual(parsed.drafts.length, 1);
      assert.strictEqual(parsed.builtins.length, 0);
      assert.deepStrictEqual(
        parsed.categories.map((entry) => entry.id),
        [category.id]
      );
    }).pipe(Effect.scoped, Effect.provide(layerFor(store)));
  });

  it.effect("round-trips questions and images through the archive", () => {
    const source = createUserStore();
    const target = createUserStore();
    return Effect.gen(function* roundTrips() {
      const label = labels();
      yield* Effect.promise(
        async () => await addCustomQuestion(imageDraft(), source)
      );

      const archive = yield* Effect.scoped(
        Effect.gen(function* exportsArchive() {
          const play = yield* HtmlPlay.make(ZipPanel, {});
          yield* play.click(HtmlLocator.role("button", { name: label.export }));
          const downloads = yield* waitForDownloads();
          assert.strictEqual(downloads.length, 1);
          assert.strictEqual(downloads[0]?.name, "question-set.zip");
          return downloads[0];
        }).pipe(Effect.provide(layerFor(source)))
      );

      yield* Effect.scoped(
        Effect.gen(function* importsArchive() {
          const play = yield* HtmlPlay.make(ZipPanel, {});
          yield* play.change(HtmlLocator.label(label.import), {
            files: [archive],
          });
          yield* waitFor(() =>
            play.expect(Locator.text(label.imported(1))).toExist()
          );

          const questions = customQuestionsSnapshot(target);
          assert.strictEqual(questions.length, 1);
          const [draft] = yield* Effect.promise(
            async () => await Promise.all(questions.map(draftFromStored))
          );
          assert.ok(draft !== undefined);

          assert.strictEqual(draft.categoria, "a");
          assert.deepStrictEqual(draft.correct, ["a"]);
          assert.strictEqual(draft.q.text.ro, "Care este viteza maximă?");
          assert.strictEqual(draft.q.text.en, "What is the maximum speed?");
          assert.strictEqual(draft.ans.a?.text.ro, "50 km/h");
          assert.strictEqual(draft.ans.b?.text.ro, "90 km/h");

          const questionImage = yield* Effect.promise(
            async () => await bytesOf(draft.q.image)
          );
          const answerImage = yield* Effect.promise(
            async () => await bytesOf(draft.ans.a?.image)
          );
          assert.deepStrictEqual(questionImage, [
            ...bytesOfBase64(PNG_QUESTION),
          ]);
          assert.deepStrictEqual(answerImage, [...bytesOfBase64(PNG_ANSWER)]);
        }).pipe(Effect.provide(layerFor(target)))
      );
    });
  });

  it.effect("surfaces a corrupt archive", () => {
    const store = createUserStore();
    return Effect.gen(function* rejectsCorruptArchive() {
      const label = labels();
      const play = yield* HtmlPlay.make(ZipPanel, {});

      yield* play.change(HtmlLocator.label(label.import), {
        files: [
          new File(["not a question set"], "broken.zip", {
            type: "application/zip",
          }),
        ],
      });

      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText(new RegExp(label.importError, "u"));
      assert.strictEqual(customQuestionsSnapshot(store).length, 0);
    }).pipe(Effect.scoped, Effect.provide(layerFor(store)));
  });

  it.effect("shows the field path for a malformed v3 set", () => {
    const store = createUserStore();
    return Effect.gen(function* reportsFieldPath() {
      const label = labels();
      const play = yield* HtmlPlay.make(ZipPanel, {});
      const document = {
        format: QUESTION_SET_FORMAT,
        version: 3,
        categories: [],
        questions: [
          {
            category: "a",
            primaryLanguage: "ro",
            correct: ["a"],
            question: { text: { fr: "Bonjour" } },
            answers: {
              a: { text: { ro: "Da" } },
              b: { text: { ro: "Nu" } },
            },
          },
        ],
      };
      const archive = new File(
        [
          new Uint8Array(
            zipSync({ "set.json": strToU8(JSON.stringify(document)) })
          ),
        ],
        "bad.zip",
        { type: "application/zip" }
      );

      yield* play.change(HtmlLocator.label(label.import), {
        files: [archive],
      });

      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/questions\[0\]\.question\.text\.fr/u);
      assert.strictEqual(customQuestionsSnapshot(store).length, 0);
    }).pipe(Effect.scoped, Effect.provide(layerFor(store)));
  });

  it.effect("reports how many questions the archive added", () => {
    const store = createUserStore();
    return Effect.gen(function* reportsImportedCount() {
      const label = labels();
      const play = yield* HtmlPlay.make(ZipPanel, {});
      const archive = yield* Effect.promise(
        async () =>
          await archiveOf([textDraft(), textDraft("Cine are prioritate?")])
      );

      yield* play.change(HtmlLocator.label(label.import), {
        files: [archive],
      });

      yield* play.expect(Locator.text(label.imported(2))).toExist();
      assert.strictEqual(customQuestionsSnapshot(store).length, 2);
    }).pipe(Effect.scoped, Effect.provide(layerFor(store)));
  });

  it.effect("round-trips a custom category with its labels", () => {
    const source = createUserStore();
    const target = createUserStore();
    const category = addCategory({ ro: "Semne noi", en: "New signs" }, source);
    return Effect.gen(function* roundTripsCategory() {
      const label = labels();
      yield* Effect.promise(
        async () =>
          await addCustomQuestion(
            {
              ...textDraft(),
              categoria: category.id,
              primaryLang: "ro",
            },
            source
          )
      );

      const archive = yield* Effect.scoped(
        Effect.gen(function* exportsArchive() {
          const play = yield* HtmlPlay.make(ZipPanel, {});
          yield* play.click(HtmlLocator.role("button", { name: label.export }));
          const downloads = yield* waitForDownloads();
          return downloads[0];
        }).pipe(Effect.provide(layerFor(source)))
      );

      yield* Effect.scoped(
        Effect.gen(function* importsArchive() {
          const play = yield* HtmlPlay.make(ZipPanel, {});
          yield* play.change(HtmlLocator.label(label.import), {
            files: [archive],
          });
          yield* waitFor(() =>
            play.expect(Locator.text(label.imported(1))).toExist()
          );

          assert.deepStrictEqual(
            categoriesSnapshot(target).find((entry) => entry.id === category.id)
              ?.labels,
            { ro: "Semne noi", en: "New signs" }
          );
          const [question] = customQuestionsSnapshot(target);
          assert.strictEqual(question?.categoria, category.id);
          assert.strictEqual(question?.primaryLang, "ro");
        }).pipe(Effect.provide(layerFor(target)))
      );
    });
  });

  it.effect("restores a hidden built-in and reports it", () => {
    const target = createUserStore();
    hideCategory("a", target);
    return Effect.gen(function* restoresHiddenCategory() {
      const label = labels();
      const archive = yield* Effect.promise(
        async () => await archiveOf([textDraft()])
      );

      yield* Effect.scoped(
        Effect.gen(function* importsArchive() {
          const play = yield* HtmlPlay.make(ZipPanel, {});
          yield* play.change(HtmlLocator.label(label.import), {
            files: [archive],
          });
          yield* waitFor(() =>
            play.expect(Locator.text(label.imported(1))).toExist()
          );
          yield* play.expect(Locator.text(label.restored(1))).toExist();
        }).pipe(Effect.provide(layerFor(target)))
      );

      assert.strictEqual(hiddenCategoryIds(target).has("a"), false);
      assert.strictEqual(customQuestionsSnapshot(target)[0]?.categoria, "a");
    });
  });
});
