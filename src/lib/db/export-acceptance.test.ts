import { Effect } from "effect";
import { unzipSync } from "fflate";
import type { MergeableStore } from "tinybase";
import { describe, expect, it, vi } from "vite-plus/test";

import { UserData } from "@/app/services/user-data.ts";

import { CATEGORY_IDS } from "../categories.ts";
import { addCategory } from "./category-write.ts";
import {
  addCustomQuestion,
  customQuestionsSnapshot,
} from "./custom-questions.ts";
import { hideCategory } from "./hidden-categories.ts";
import { importQuestionSet } from "./import-question-set.ts";
import { mediaIdFromHash } from "./keys.ts";
import { getMedia } from "./media.ts";
import { progressSnapshot, recordAnswer } from "./progress.ts";
import { questionEditsSnapshot, saveQuestionEdit } from "./question-edits.ts";
import { createUserStore } from "./store.ts";
import { isRecord } from "./types.ts";
import type { CustomQuestionDraft } from "./types.ts";
import { parseQuestionSetZip } from "./zip.ts";
import type { ParsedQuestionSet } from "./zip.ts";

const nodeFs = await vi.importActual<{
  readFile: (file: string) => Promise<Uint8Array>;
}>("node:fs/promises");

const nodePath = await vi.importActual<{
  join: (...parts: string[]) => string;
}>("node:path");

const nodeBuffer = await vi.importActual<{
  Blob: new (parts: Uint8Array[], options?: { type?: string }) => Blob;
}>("node:buffer");

const nodeCrypto = await vi.importActual<{
  createHash: (algorithm: string) => {
    update: (value: Uint8Array) => { digest: (encoding: "hex") => string };
  };
}>("node:crypto");

vi.stubGlobal("Blob", nodeBuffer.Blob);

const PUBLIC_DIRECTORY = new URL("../../../public/", import.meta.url).pathname;

const PNG_QUESTION =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_ANSWER =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const bytesOfBase64 = (value: string): Uint8Array => {
  const decoded = atob(value);
  const bytes = new Uint8Array(decoded.length);
  for (const [index, character] of decoded.split("").entries()) {
    bytes[index] = character.codePointAt(0) ?? 0;
  }
  return bytes;
};

const QUESTION_BYTES = bytesOfBase64(PNG_QUESTION);
const ANSWER_BYTES = bytesOfBase64(PNG_ANSWER);
const QUESTION_IMAGE = new Blob([Uint8Array.from(QUESTION_BYTES)], {
  type: "image/png",
});
const ANSWER_IMAGE = new Blob([Uint8Array.from(ANSWER_BYTES)], {
  type: "image/png",
});

const CUSTOM_CATEGORY = "01j8z6m8c9x4q2v7w3t5y6b1n0";
const EMPTY_CATEGORY = "01j8z6m8c9x4q2v7w3t5y6b1n2";

const sha = (bytes: Uint8Array): string =>
  nodeCrypto.createHash("sha256").update(bytes).digest("hex");

const hashOf = async (blob: Blob | undefined): Promise<string | undefined> => {
  if (blob === undefined) {
    return undefined;
  }
  return sha(new Uint8Array(await blob.arrayBuffer()));
};

const urlOf = (input: string | URL | Request): string => {
  if (typeof input === "string") {
    return input;
  }
  if ("url" in input) {
    return new URL(input.url).pathname;
  }
  return input.pathname;
};

globalThis.fetch = async (input: string | URL | Request) => {
  const file = nodePath.join(
    PUBLIC_DIRECTORY,
    urlOf(input).replace(/^\//u, "")
  );
  const bytes = await nodeFs.readFile(file);
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": "image/jpeg" },
  });
};

const hideAllExcept = (
  store: MergeableStore,
  keep: readonly string[]
): void => {
  for (const id of CATEGORY_IDS) {
    if (!keep.includes(id)) {
      hideCategory(id, store);
    }
  }
};

const exportBlob = async (store: MergeableStore): Promise<Blob> => {
  const program: Effect.Effect<Blob> = Effect.gen(function* exportStore() {
    const service = yield* UserData;
    return yield* service.exportSet();
  }).pipe(Effect.provide(UserData.layerFor(store)));
  return await Effect.runPromise(program);
};

const exportSet = async (store: MergeableStore): Promise<ParsedQuestionSet> => {
  const blob = await exportBlob(store);
  return parseQuestionSetZip(new Uint8Array(await blob.arrayBuffer()));
};

const imagePaths = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap(imagePaths);
  }
  if (!isRecord(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([key, entry]) =>
    key === "image" && typeof entry === "string" ? [entry] : imagePaths(entry)
  );
};

const archiveOf = async (store: MergeableStore) => {
  const blob = await exportBlob(store);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const files = unzipSync(bytes);
  const setFile = files["set.json"];
  if (setFile === undefined) {
    throw new Error("The exported archive has no set.json.");
  }
  return {
    files,
    references: imagePaths(JSON.parse(new TextDecoder().decode(setFile))),
    parsed: parseQuestionSetZip(bytes),
  };
};

const draft = (
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  categoria: CUSTOM_CATEGORY,
  primaryLang: "ro",
  correct: ["a", "c"],
  q: {
    text: {
      ro: "Care este viteza maximă?",
      en: "What is the maximum speed?",
    },
    image: QUESTION_IMAGE,
  },
  ans: {
    a: { text: { ro: "50 km/h", en: "50 km/h" }, image: QUESTION_IMAGE },
    b: { text: { ro: "90 km/h", en: "90 km/h" } },
    c: { text: { ro: "130 km/h", en: "130 km/h" } },
  },
  ...overrides,
});

const seededStore = async (): Promise<MergeableStore> => {
  const store = createUserStore();
  hideAllExcept(store, ["a", "b"]);
  addCategory({ ro: "Legislație nouă", en: "New legislation" }, store, {
    id: CUSTOM_CATEGORY,
    now: 1,
  });
  await addCustomQuestion(draft(), store);
  await saveQuestionEdit(
    {
      id: "b-1",
      categoria: "b",
      primaryLang: "ro",
      correct: ["a"],
      q: { text: { ro: "Întrebare editată" }, image: ANSWER_IMAGE },
      ans: {
        a: { text: { ro: "Da" }, image: ANSWER_IMAGE },
        b: { text: { ro: "Nu" } },
      },
    },
    store
  );
  recordAnswer("a-1", true, store);
  recordAnswer("b-1", false, store);
  store.setValue("lang", "de");
  return store;
};

describe("question set export acceptance", () => {
  it("writes distinct image bytes once and resolves every reference", async () => {
    const { files, references } = await archiveOf(await seededStore());
    const entries = Object.keys(files)
      .filter((name) => name !== "set.json")
      .toSorted();
    const hashes = entries.map((name) => sha(files[name] as Uint8Array));

    expect(new Set(references)).toStrictEqual(new Set(entries));
    expect(new Set(hashes).size).toBe(entries.length);
    expect(
      references.some((reference) => reference.includes("ans"))
    ).toBeFalsy();
  });

  it("exports custom content with readable answer keys and correct sets", async () => {
    const exported = await exportSet(await seededStore());
    const [custom] = exported.drafts;
    expect({
      categoria: custom?.categoria,
      primaryLang: custom?.primaryLang,
      correct: custom?.correct,
      answers: Object.keys(custom?.ans ?? {}),
      text: custom?.q.text,
    }).toStrictEqual({
      categoria: CUSTOM_CATEGORY,
      primaryLang: "ro",
      correct: ["a", "c"],
      answers: ["a", "b", "c"],
      text: {
        ro: "Care este viteza maximă?",
        en: "What is the maximum speed?",
      },
    });
    await expect(hashOf(custom?.q.image)).resolves.toBe(sha(QUESTION_BYTES));
    await expect(hashOf(custom?.ans.a?.image)).resolves.toBe(
      sha(QUESTION_BYTES)
    );
  });

  it("excludes hidden built-in categories and keeps empty custom categories", async () => {
    const store = createUserStore();
    hideCategory("a", store);
    addCategory({ ro: "Goală" }, store, { id: EMPTY_CATEGORY, now: 1 });
    await addCustomQuestion(draft({ categoria: "a" }), store);

    const parsed = await exportSet(store);

    expect({
      hiddenBuiltin: parsed.builtins.some(
        (builtin) => builtin.categoria === "a"
      ),
      drafts: parsed.drafts,
      emptyCategory: parsed.categories.some(
        (category) => category.id === EMPTY_CATEGORY
      ),
      hiddenCategory: parsed.categories.some((category) => category.id === "a"),
      visibleBuiltin: parsed.builtins.some(
        (builtin) => builtin.categoria === "b"
      ),
    }).toStrictEqual({
      hiddenBuiltin: false,
      drafts: [],
      emptyCategory: true,
      hiddenCategory: false,
      visibleBuiltin: true,
    });
  });

  it("round-trips content, mints new custom ids and keeps local state", async () => {
    const source = await seededStore();
    const parsed = await exportSet(source);
    const [sourceCustom] = customQuestionsSnapshot(source);
    const target = createUserStore();
    hideAllExcept(target, ["a", "b"]);
    recordAnswer("a-1", true, target);
    target.setValue("lang", "hu");
    const progressBefore = progressSnapshot(target);

    const summary = await importQuestionSet(parsed, target, {
      language: "ro",
      now: 500,
    });

    const [imported] = customQuestionsSnapshot(target);
    expect(summary).toStrictEqual({
      imported: 1,
      restored: 0,
      edits: 1,
      categories: 1,
    });
    expect(imported?.id).not.toBe(sourceCustom?.id);
    expect(imported).toMatchObject({
      categoria: CUSTOM_CATEGORY,
      primaryLang: "ro",
      v: "ac",
    });
    expect(imported?.content.ro?.q.imageId).toBe(
      imported?.content.ro?.ans.a?.imageId
    );
    expect({
      progress: progressSnapshot(target),
      lang: target.getValue("lang"),
    }).toStrictEqual({ progress: progressBefore, lang: "hu" });
  });

  it("stores one media row per distinct image across questions and edits", async () => {
    const target = createUserStore();
    await importQuestionSet(await exportSet(await seededStore()), target, {
      language: "ro",
      now: 500,
    });

    const [question] = customQuestionsSnapshot(target);
    const [edit] = questionEditsSnapshot(target);
    expect(question?.content.ro?.q.imageId).toBe(
      question?.content.ro?.ans.a?.imageId
    );
    expect(edit?.content.ro?.q.imageId).toBe(edit?.content.ro?.ans.a?.imageId);
    expect(target.getRowIds("media").toSorted()).toStrictEqual(
      [sha(QUESTION_BYTES), sha(ANSWER_BYTES)].toSorted()
    );
    const [row] = target.getRowIds("media");
    await expect(getMedia(mediaIdFromHash(row))).resolves.toBeDefined();
  });

  it("keeps built-in edits idempotent across repeated imports", async () => {
    const parsed = await exportSet(await seededStore());
    const target = createUserStore();
    await importQuestionSet(parsed, target, { language: "ro", now: 500 });
    const first = questionEditsSnapshot(target);
    await importQuestionSet(parsed, target, { language: "ro", now: 600 });
    const second = questionEditsSnapshot(target);

    expect(second.map((edit) => edit.id)).toStrictEqual(["b-1"]);
    expect(second[0]?.content).toStrictEqual(first[0]?.content);
    expect(second[0]?.createdAt).toBe(first[0]?.createdAt);
    expect(target.getRowIds("media")).toHaveLength(2);
  });

  it("writes no overrides when a clean built-in set is imported twice", async () => {
    const target = createUserStore();
    hideAllExcept(target, ["a", "b"]);
    const parsed = await exportSet(target);
    await importQuestionSet(parsed, target, { language: "ro", now: 700 });
    await importQuestionSet(parsed, target, { language: "ro", now: 800 });

    expect(questionEditsSnapshot(target)).toStrictEqual([]);
  });
});
