import type { Store } from "tinybase";

import {
  collectDraftImages,
  storedFromDraft,
  validateDraft,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { putMedia } from "./media.ts";
import {
  deleteStoredQuestion,
  storedQuestionsIn,
  writeStoredQuestion,
} from "./stored-questions.ts";
import type { StoredQuestionTables } from "./stored-questions.ts";
import type { CustomQuestionDraft, MediaId } from "./types.ts";

export type StoredQuestionEdit = StoredCustomQuestion;

const EMPTY: readonly StoredQuestionEdit[] = Object.freeze([]);

const TABLES: StoredQuestionTables = {
  meta: "questionEdits",
  content: "questionEditContent",
};

const resolveMedia = async (
  draft: CustomQuestionDraft,
  store: Store
): Promise<Map<Blob, MediaId>> => {
  const images = collectDraftImages([draft]);
  const entries = await Promise.all(
    images.map(async (image) => [image, await putMedia(image, store)] as const)
  );
  return new Map(entries);
};

export const questionEditsSnapshot = (
  store: Store
): readonly StoredQuestionEdit[] => {
  const edits = storedQuestionsIn(store, TABLES);
  return edits.length === 0 ? EMPTY : edits;
};

export const questionEditOf = (
  store: Store,
  id: string
): StoredQuestionEdit | undefined =>
  questionEditsSnapshot(store).find((edit) => edit.id === id);

export const editedQuestionIds = (store: Store): ReadonlySet<string> =>
  new Set(questionEditsSnapshot(store).map((edit) => edit.id));

export const replaceQuestionEdit = (
  store: Store,
  edit: StoredQuestionEdit
): void => {
  deleteStoredQuestion(store, TABLES, edit.id);
  writeStoredQuestion(store, TABLES, edit);
};

export const saveQuestionEdit = async (
  draft: CustomQuestionDraft,
  store: Store
): Promise<StoredQuestionEdit> => {
  validateDraft(draft);
  const { id } = draft;
  if (id === undefined || id.trim().length === 0) {
    throw new Error("An edited built-in question needs an id.");
  }
  const existing = questionEditOf(store, id);
  const createdAt =
    existing?.createdAt ??
    (typeof draft.createdAt === "number" ? draft.createdAt : Date.now());
  const updatedAt = Date.now();
  const mediaIds = await resolveMedia(draft, store);
  const edit = storedFromDraft({
    id,
    draft,
    createdAt,
    updatedAt,
    mediaIds,
  });
  store.transaction(() => {
    replaceQuestionEdit(store, edit);
  });
  return edit;
};

export const removeQuestionEdit = (id: string, store: Store): void => {
  store.transaction(() => {
    deleteStoredQuestion(store, TABLES, id);
  });
};

export const restoreQuestionEdit = (
  edit: StoredQuestionEdit,
  store: Store
): void => {
  store.transaction(() => {
    writeStoredQuestion(store, TABLES, edit);
  });
};
