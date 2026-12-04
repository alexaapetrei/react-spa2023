import "fake-indexeddb/auto";
import { describe, expect, it } from "vite-plus/test";

import {
  customContentRowId,
  mediaIdFromHash,
  splitCustomContentRowId,
} from "./keys.ts";
import { createStorePersistence } from "./persist.ts";
import { createUserStore } from "./store.ts";

const progressRow = {
  questionId: "a-1",
  categoria: "a",
  verdict: "correct",
  answeredAt: 1,
  attempts: 2,
};

const contentRow = {
  questionId: "a-1",
  lang: "ro",
  text: "Intrebare",
  answers: { "1": "Da" },
  search: "intrebare a",
  imageId: null,
};

const mediaRow = {
  mime: "image/webp",
  bytes: 2048,
  width: 640,
  height: 480,
  createdAt: 1,
};

describe("db schemas", () => {
  it("accepts valid user rows and rejects out-of-schema values", () => {
    const store = createUserStore();
    store.setRow("progress", "a-1", progressRow);
    store.setRow("progress", "a-2", {
      ...progressRow,
      questionId: "a-2",
      verdict: "maybe",
    });
    store.setRow("customContent", customContentRowId("a-1", "ro"), contentRow);
    store.setRow("customContent", "a-2|fr", {
      ...contentRow,
      questionId: "a-2",
      lang: "fr",
    });
    store.setRow("customQuestions", "a-1", {
      categoria: "a",
      correct: "1",
      createdAt: 1,
      updatedAt: 2,
    });
    store.setRow("media", mediaIdFromHash("ab"), mediaRow);
    store.setRow("media", mediaIdFromHash("cd"), {
      ...mediaRow,
      bytes: "2048",
    });
    store.setValue("lang", "de");
    store.setValue("schemaVersion", "2");
    store.setValue("lastCategoria", "a");
    store.setValue("unknown", 1);

    expect({
      progress: { ...store.getRow("progress", "a-1") },
      invalidVerdict: store.getCell("progress", "a-2", "verdict"),
      content: { ...store.getRow("customContent", "a-1|ro") },
      invalidLang: store.getCell("customContent", "a-2|fr", "lang"),
      customQuestion: { ...store.getRow("customQuestions", "a-1") },
      media: { ...store.getRow("media", "ab") },
      invalidMedia: store.getCell("media", "cd", "bytes"),
      values: {
        schemaVersion: store.getValue("schemaVersion"),
        lang: store.getValue("lang"),
        legacyMigrationVersion: store.getValue("legacyMigrationVersion"),
        lastCategoria: store.getValue("lastCategoria"),
        unknown: store.getValue("unknown"),
      },
    }).toStrictEqual({
      progress: progressRow,
      invalidVerdict: undefined,
      content: contentRow,
      invalidLang: undefined,
      customQuestion: {
        categoria: "a",
        correct: "1",
        createdAt: 1,
        updatedAt: 2,
      },
      media: mediaRow,
      invalidMedia: undefined,
      values: {
        schemaVersion: 4,
        lang: "de",
        legacyMigrationVersion: 0,
        lastCategoria: "a",
        unknown: undefined,
      },
    });
  });
});

describe("db id builders", () => {
  it("round-trips custom content row ids", () => {
    expect({
      rowId: customContentRowId("a-1", "hu"),
      split: splitCustomContentRowId("a-1|hu"),
      missingSeparator: splitCustomContentRowId("a-1"),
      invalidLang: splitCustomContentRowId("a-1|fr"),
      leadingSeparator: splitCustomContentRowId("|ro"),
    }).toStrictEqual({
      rowId: "a-1|hu",
      split: { questionId: "a-1", lang: "hu" },
      missingSeparator: undefined,
      invalidLang: undefined,
      leadingSeparator: undefined,
    });
  });

  it("normalizes media ids from content hashes", () => {
    expect(mediaIdFromHash(" ABCD ")).toBe("abcd");
    expect(() => mediaIdFromHash("  ")).toThrow(
      "A media id requires a content hash."
    );
  });
});

describe("db persistence", () => {
  it("persists and reloads the user store", async () => {
    const dbName = "urssur-user-test-reload";
    const store = createUserStore();
    const persistence = createStorePersistence(store, dbName);
    await persistence.ready;
    store.setRow("progress", "a-1", progressRow);
    store.setRow("customContent", customContentRowId("a-1", "ro"), contentRow);
    store.setRow("media", mediaIdFromHash("ab"), mediaRow);
    store.setValue("lang", "de");
    store.setValue("lastCategoria", "a");
    await persistence.destroy();

    const reopened = createUserStore();
    const second = createStorePersistence(reopened, dbName);
    await second.ready;

    expect({
      progress: { ...reopened.getRow("progress", "a-1") },
      content: { ...reopened.getRow("customContent", "a-1|ro") },
      media: { ...reopened.getRow("media", "ab") },
      lang: reopened.getValue("lang"),
      lastCategoria: reopened.getValue("lastCategoria"),
      schemaVersion: reopened.getValue("schemaVersion"),
    }).toStrictEqual({
      progress: progressRow,
      content: contentRow,
      media: mediaRow,
      lang: "de",
      lastCategoria: "a",
      schemaVersion: 4,
    });

    await second.destroy();
  });
});
