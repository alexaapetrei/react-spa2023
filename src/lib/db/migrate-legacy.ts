import type { Store } from "tinybase";

import { categoryOf } from "./progress.ts";
import { LANGUAGES, isRecord } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  JsonRecord,
  JsonValue,
  Language,
} from "./types.ts";

export const LEGACY_MIGRATION_VERSION = 1;

export interface LegacySnapshot {
  progress: { corecte: string[]; gresite: string[] };
  drafts: CustomQuestionDraft[];
}

type LegacyProgress = LegacySnapshot["progress"];

const LEGACY_PROGRESS_KEY = "state";
const LEGACY_QUESTIONS_KEY = "custom-questions";
const LEGACY_DB_NAME = "urssur-custom-questions";
const LEGACY_STORE_NAME = "records";

const emptyProgress = (): LegacyProgress => ({ corecte: [], gresite: [] });

const toIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is string => typeof item === "string" && item.length > 0
      )
    : [];

const readStorage = (key: string): string | null => {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

const parseArray = (raw: string): JsonValue[] | undefined => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const parseProgress = (raw: string | null): LegacyProgress => {
  if (raw === null) {
    return emptyProgress();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return emptyProgress();
    }
    return { corecte: toIds(parsed.corecte), gresite: toIds(parsed.gresite) };
  } catch {
    return emptyProgress();
  }
};

const openLegacyDatabase = async (): Promise<IDBDatabase> => {
  const { promise, resolve, reject } = Promise.withResolvers<IDBDatabase>();
  const request = indexedDB.open(LEGACY_DB_NAME);
  let settled = false;
  request.addEventListener("success", () => {
    if (settled) {
      request.result.close();
      return;
    }
    settled = true;
    resolve(request.result);
  });
  request.addEventListener("error", () => {
    settled = true;
    reject(request.error ?? new Error("Could not open legacy questions."));
  });
  request.addEventListener("blocked", () => {
    settled = true;
    reject(new Error("Legacy questions are blocked."));
  });
  return await promise;
};

const readLegacyRecord = async (database: IDBDatabase): Promise<JsonValue> => {
  const { promise, resolve, reject } = Promise.withResolvers<JsonValue>();
  const transaction = database.transaction(LEGACY_STORE_NAME, "readonly");
  const request = transaction
    .objectStore(LEGACY_STORE_NAME)
    .get(LEGACY_QUESTIONS_KEY);
  let value: JsonValue = null;
  request.addEventListener("success", () => {
    const result: unknown = request.result;
    value =
      result === null ||
      typeof result === "string" ||
      typeof result === "number" ||
      typeof result === "boolean" ||
      isRecord(result) ||
      Array.isArray(result)
        ? result
        : null;
  });
  request.addEventListener("error", () => {
    reject(request.error ?? new Error("Could not read legacy questions."));
  });
  transaction.addEventListener("complete", () => {
    resolve(value);
  });
  transaction.addEventListener("error", () => {
    reject(transaction.error ?? new Error("Could not read legacy questions."));
  });
  transaction.addEventListener("abort", () => {
    reject(
      transaction.error ?? new Error("Reading legacy questions was aborted.")
    );
  });
  return await promise;
};

const readLegacyDatabase = async (): Promise<JsonValue[] | undefined> => {
  let database: IDBDatabase | undefined;
  try {
    database = await openLegacyDatabase();
    if (!database.objectStoreNames.contains(LEGACY_STORE_NAME)) {
      return undefined;
    }
    const value = await readLegacyRecord(database);
    return Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  } finally {
    database?.close();
  }
};

const legacyDatabaseExists = async (): Promise<boolean> => {
  const databases = indexedDB.databases?.bind(indexedDB);
  if (databases === undefined) {
    return (
      readStorage(LEGACY_QUESTIONS_KEY) !== null ||
      readStorage(LEGACY_PROGRESS_KEY) !== null
    );
  }
  try {
    const list = await databases();
    return list.some((database) => database.name === LEGACY_DB_NAME);
  } catch {
    return false;
  }
};

const readLegacyQuestions = async (): Promise<JsonValue[]> => {
  if (typeof indexedDB !== "undefined" && (await legacyDatabaseExists())) {
    const saved = await readLegacyDatabase();
    if (saved !== undefined) {
      return saved;
    }
  }
  const raw = readStorage(LEGACY_QUESTIONS_KEY);
  return raw === null ? [] : (parseArray(raw) ?? []);
};

const isContentRecord = (
  value: JsonValue
): value is { text: JsonRecord; image?: JsonValue } =>
  isRecord(value) &&
  isRecord(value.text) &&
  Object.values(value.text).every((text) => typeof text === "string");

const localizedText = (text: JsonRecord): Partial<Record<Language, string>> => {
  const localized: Partial<Record<Language, string>> = {};
  for (const language of LANGUAGES) {
    const value = text[language];
    if (typeof value === "string") {
      localized[language] = value;
    }
  }
  return localized;
};

const isBlob = (value: JsonValue | undefined): value is JsonValue & Blob => {
  if (!isRecord(value)) {
    return false;
  }
  const { arrayBuffer, size, type } = value;
  return (
    typeof arrayBuffer === "function" &&
    typeof size === "number" &&
    typeof type === "string"
  );
};

const blobFromImage = async (
  image: JsonValue | undefined
): Promise<Blob | undefined> => {
  if (isBlob(image)) {
    return image;
  }
  if (typeof image !== "string" || !image.startsWith("data:image/")) {
    return undefined;
  }
  try {
    const response = await fetch(image);
    return response.ok ? await response.blob() : undefined;
  } catch {
    return undefined;
  }
};

const normalizeContent = async (
  value: JsonValue
): Promise<CustomQuestionContent | undefined> => {
  if (typeof value === "string") {
    return { text: { ro: value } };
  }
  if (!isContentRecord(value)) {
    return undefined;
  }
  const text = localizedText(value.text);
  const image = await blobFromImage(value.image);
  return image === undefined ? { text } : { text, image };
};

const correctAnswerKeys = (value: string): string[] =>
  value.replaceAll(",", "").split("").filter(Boolean);

const normalizeDraft = async (
  value: JsonValue
): Promise<CustomQuestionDraft | undefined> => {
  if (!isRecord(value)) {
    return undefined;
  }
  if (value.id !== undefined && typeof value.id !== "string") {
    return undefined;
  }
  if (typeof value.categoria !== "string" || typeof value.v !== "string") {
    return undefined;
  }
  const rawAnswers = value.ans;
  if (!isRecord(rawAnswers)) {
    return undefined;
  }
  const q = await normalizeContent(value.q);
  if (q === undefined) {
    return undefined;
  }
  const entries = await Promise.all(
    Object.entries(rawAnswers).map(
      async ([key, content]) => [key, await normalizeContent(content)] as const
    )
  );
  const answers = entries.filter(
    (entry): entry is readonly [string, CustomQuestionContent] =>
      entry[1] !== undefined
  );
  if (answers.length !== entries.length) {
    return undefined;
  }
  const draft: CustomQuestionDraft = {
    categoria: value.categoria,
    correct: correctAnswerKeys(value.v),
    q,
    ans: Object.fromEntries(answers),
  };
  if (typeof value.id === "string" && value.id.length > 0) {
    draft.id = value.id;
  }
  if (typeof value.createdAt === "number" && Number.isFinite(value.createdAt)) {
    draft.createdAt = value.createdAt;
  }
  return draft;
};

const ignoreFailure = (): undefined => undefined;

const normalizeDrafts = async (
  values: readonly JsonValue[]
): Promise<CustomQuestionDraft[]> => {
  const normalized = await Promise.all(
    values.map(
      async (value) => await normalizeDraft(value).catch(ignoreFailure)
    )
  );
  const drafts: CustomQuestionDraft[] = [];
  const collectedIds = new Set<string>();
  for (const draft of normalized) {
    if (draft === undefined) {
      continue;
    }
    if (draft.id !== undefined) {
      if (collectedIds.has(draft.id)) {
        continue;
      }
      collectedIds.add(draft.id);
    }
    drafts.push(draft);
  }
  return drafts;
};

export const readLegacySnapshot = async (): Promise<LegacySnapshot> => {
  const progress = parseProgress(readStorage(LEGACY_PROGRESS_KEY));
  let drafts: CustomQuestionDraft[];
  try {
    drafts = await normalizeDrafts(await readLegacyQuestions());
  } catch {
    drafts = [];
  }
  return { progress, drafts };
};

export const migrateLegacy = async (
  writer: (drafts: readonly CustomQuestionDraft[]) => Promise<void>,
  store: Store
): Promise<{ migrated: boolean; questions: number; answers: number }> => {
  const version = store.getValue("legacyMigrationVersion");
  if (typeof version === "number" && version >= LEGACY_MIGRATION_VERSION) {
    return { migrated: false, questions: 0, answers: 0 };
  }

  const snapshot = await readLegacySnapshot();
  const answeredAt = Date.now();
  let answers = 0;

  store.transaction(() => {
    const verdicts = [
      ["correct", snapshot.progress.corecte],
      ["wrong", snapshot.progress.gresite],
    ] as const;
    for (const [verdict, ids] of verdicts) {
      for (const questionId of ids) {
        if (store.hasRow("progress", questionId)) {
          continue;
        }
        store.setRow("progress", questionId, {
          questionId,
          categoria: categoryOf(questionId),
          verdict,
          answeredAt,
          attempts: 1,
        });
        answers += 1;
      }
    }
  });

  await writer(snapshot.drafts);
  store.setValue("legacyMigrationVersion", LEGACY_MIGRATION_VERSION);

  return { migrated: true, questions: snapshot.drafts.length, answers };
};
