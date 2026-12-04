import "fake-indexeddb/auto";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { categoryDeleteCounts, deleteCategory } from "./category-delete.ts";
import { addCategory } from "./category-write.ts";
import {
  addCustomQuestion,
  customQuestionsSnapshot,
} from "./custom-questions.ts";
import { customContentRowId } from "./keys.ts";
import { createMediaStore, hasMedia } from "./media.ts";
import { recordAnswer } from "./progress.ts";
import { createUserStore } from "./store.ts";
import type { CustomQuestionDraft } from "./types.ts";

const nodeBuffer = (await vi.importActual("node:buffer")) as {
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
};

const pngBlob = (bytes: readonly number[]): Blob =>
  new nodeBuffer.Blob([Uint8Array.from(bytes)], { type: "image/png" });

const draft = (
  categoria: string,
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  categoria,
  correct: ["a"],
  q: { text: { ro: "Question" } },
  ans: {
    a: { text: { ro: "Answer A" } },
    b: { text: { ro: "Answer B" } },
  },
  ...overrides,
});

describe(deleteCategory, () => {
  let store: MergeableStore;

  beforeEach(async () => {
    store = createUserStore();
    await createMediaStore(store).sweep([]);
  });

  it("cascades through questions, content and progress", async () => {
    const category = addCategory({ ro: "Custom" }, store, { id: "mycat" });
    const other = addCategory({ ro: "Other" }, store, { id: "othercat" });
    const first = await addCustomQuestion(
      draft("mycat", { id: "mycat-custom-1" }),
      store
    );
    const second = await addCustomQuestion(
      draft("mycat", {
        id: "mycat-custom-2",
        q: { text: { ro: "Question", en: "Question" } },
        ans: {
          a: { text: { ro: "Answer A", en: "Answer A" } },
          b: { text: { ro: "Answer B", en: "Answer B" } },
        },
      }),
      store
    );
    const kept = await addCustomQuestion(
      draft("othercat", { id: "othercat-custom-1" }),
      store
    );

    recordAnswer(first.id, true, store);
    recordAnswer(first.id, false, store);
    recordAnswer(second.id, true, store);
    recordAnswer(kept.id, true, store);

    expect(categoryDeleteCounts(category.id, store)).toStrictEqual({
      questions: 2,
      answered: 2,
      attempts: 3,
    });

    const counts = await deleteCategory(category.id, store);

    expect(counts).toStrictEqual({
      questions: 2,
      answered: 2,
      attempts: 3,
    });
    expect({
      category: store.hasRow("categories", category.id),
      other: store.hasRow("categories", other.id),
      questions: store.getRowIds("customQuestions"),
      deletedContent: [
        store.hasRow("customContent", customContentRowId(first.id, "ro")),
        store.hasRow("customContent", customContentRowId(second.id, "ro")),
        store.hasRow("customContent", customContentRowId(second.id, "en")),
      ],
      keptContent: store.hasRow(
        "customContent",
        customContentRowId(kept.id, "ro")
      ),
      progress: store.getRowIds("progress"),
    }).toStrictEqual({
      category: false,
      other: true,
      questions: [kept.id],
      deletedContent: [false, false, false],
      keptContent: true,
      progress: [kept.id],
    });
    expect(
      customQuestionsSnapshot(store).map((question) => question.id)
    ).toStrictEqual([kept.id]);
  });

  it("refuses built-in categories and leaves their data intact", async () => {
    const question = await addCustomQuestion(
      draft("a", { id: "a-custom-1" }),
      store
    );
    recordAnswer(question.id, true, store);

    await expect(deleteCategory("a", store)).rejects.toThrow(/built-in/u);

    expect({
      question: store.hasRow("customQuestions", question.id),
      content: store.hasRow(
        "customContent",
        customContentRowId(question.id, "ro")
      ),
      progress: store.hasRow("progress", question.id),
    }).toStrictEqual({ question: true, content: true, progress: true });
  });

  it("rejects an unknown category", async () => {
    await expect(deleteCategory("missingcat", store)).rejects.toThrow(
      /No custom category/u
    );
  });

  it("sweeps only unreferenced media after the delete", async () => {
    const shared = pngBlob([137, 80, 78, 71, 1]);
    const unique = pngBlob([137, 80, 78, 71, 2]);
    addCategory({ ro: "Delete me" }, store, { id: "deletecat" });
    addCategory({ ro: "Keep me" }, store, { id: "keepcat" });

    const removed = await addCustomQuestion(
      draft("deletecat", {
        id: "deletecat-custom-1",
        q: { text: { ro: "Shared" }, image: shared },
        ans: {
          a: { text: { ro: "A" } },
          b: { text: { ro: "B" }, image: unique },
        },
      }),
      store
    );
    const kept = await addCustomQuestion(
      draft("keepcat", {
        id: "keepcat-custom-1",
        ans: {
          a: { text: { ro: "A" } },
          b: { text: { ro: "B" }, image: shared },
        },
      }),
      store
    );
    const sharedId = removed.content.ro?.q.imageId;
    const uniqueId = removed.content.ro?.ans.b.imageId;
    const keptSharedId = kept.content.ro?.ans.b.imageId;

    if (sharedId === undefined || uniqueId === undefined) {
      throw new Error("The seeded questions did not store their images.");
    }

    expect({
      keptShared: keptSharedId,
      distinct: uniqueId !== sharedId,
    }).toStrictEqual({ keptShared: sharedId, distinct: true });

    await deleteCategory("deletecat", store);

    expect({
      shared: await hasMedia(sharedId),
      unique: await hasMedia(uniqueId),
      rows: store.getRowIds("media"),
    }).toStrictEqual({ shared: true, unique: false, rows: [sharedId] });
  });
});
