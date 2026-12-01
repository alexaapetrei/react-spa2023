import { categoryOf } from "./progress.ts";
import { userStore } from "./store.ts";
import { LANGUAGES } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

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

const parseArray = (raw: string): unknown[] | undefined => {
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

const openLegacyDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(LEGACY_DB_NAME);
    let settled = false;
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      settled = true;
      reject(request.error ?? new Error("Could not open legacy questions."));
    };
    request.onblocked = () => {
      settled = true;
      reject(new Error("Legacy questions are blocked."));
    };
  });

const readLegacyRecord = (database: IDBDatabase): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const transaction = database.transaction(LEGACY_STORE_NAME, "readonly");
    const request = transaction
      .objectStore(LEGACY_STORE_NAME)
      .get(LEGACY_QUESTIONS_KEY);
    let value: unknown;
    request.onsuccess = () => {
      value = request.result;
    };
    request.onerror = () =>
      reject(request.error ?? new Error("Could not read legacy questions."));
    transaction.oncomplete = () => resolve(value);
    transaction.onerror = () =>
      reject(
        transaction.error ?? new Error("Could not read legacy questions.")
      );
    transaction.onabort = () =>
      reject(
        transaction.error ?? new Error("Reading legacy questions was aborted.")
      );
  });

const readLegacyDatabase = async (): Promise<unknown[] | undefined> => {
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

const readLegacyQuestions = async (): Promise<unknown[]> => {
  if (typeof indexedDB !== "undefined") {
    const saved = await readLegacyDatabase();
    if (saved !== undefined) {
      return saved;
    }
  }
  const raw = readStorage(LEGACY_QUESTIONS_KEY);
  return raw === null ? [] : (parseArray(raw) ?? []);
};

const isContentRecord = (
  value: unknown
): value is { text: Record<string, unknown>; image?: unknown } =>
  isRecord(value) &&
  isRecord(value.text) &&
  Object.values(value.text).every((text) => typeof text === "string");

const localizedText = (
  text: Record<string, unknown>
): Partial<Record<Language, string>> => {
  const localized: Partial<Record<Language, string>> = {};
  for (const language of LANGUAGES) {
    const value = text[language];
    if (typeof value === "string") {
      localized[language] = value;
    }
  }
  return localized;
};

const isBlob = (value: unknown): value is Blob =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Blob).arrayBuffer === "function" &&
  typeof (value as Blob).size === "number" &&
  typeof (value as Blob).type === "string";

const blobFromImage = async (image: unknown): Promise<Blob | undefined> => {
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
  value: unknown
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
  value: unknown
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
  if (!isRecord(value.ans)) {
    return undefined;
  }
  const q = await normalizeContent(value.q);
  if (q === undefined) {
    return undefined;
  }
  const ans: Record<string, CustomQuestionContent> = {};
  for (const [key, content] of Object.entries(value.ans)) {
    const normalized = await normalizeContent(content);
    if (normalized === undefined) {
      return undefined;
    }
    ans[key] = normalized;
  }
  const draft: CustomQuestionDraft = {
    categoria: value.categoria,
    correct: correctAnswerKeys(value.v),
    q,
    ans,
  };
  if (typeof value.id === "string" && value.id.length > 0) {
    draft.id = value.id;
  }
  if (typeof value.createdAt === "number" && Number.isFinite(value.createdAt)) {
    draft.createdAt = value.createdAt;
  }
  return draft;
};

const normalizeDrafts = async (
  values: readonly unknown[]
): Promise<CustomQuestionDraft[]> => {
  const drafts: CustomQuestionDraft[] = [];
  const collectedIds = new Set<string>();
  for (const value of values) {
    const draft = await normalizeDraft(value).catch(() => {});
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
  let drafts: CustomQuestionDraft[] = [];
  try {
    drafts = await normalizeDrafts(await readLegacyQuestions());
  } catch {
    drafts = [];
  }
  return { progress, drafts };
};

export const migrateLegacy = async (
  writer: (drafts: readonly CustomQuestionDraft[]) => Promise<void>
): Promise<{ migrated: boolean; questions: number; answers: number }> => {
  const store = userStore();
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
