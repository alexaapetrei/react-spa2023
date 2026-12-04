import type { Store } from "tinybase";

import type { CategoryLabels } from "../categories.ts";
import { builtInQuestionCategory } from "./builtin-questions.ts";
import { hiddenCategoryIds, isBuiltInCategory } from "./categories.ts";
import { addCategory } from "./category-write.ts";
import {
  collectDraftImages,
  contentRow,
  primaryLanguageOfDraft,
  questionRow,
  storedFromDraft,
  validateDraft,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { restoreCategory } from "./hidden-categories.ts";
import { customContentRowId } from "./keys.ts";
import { putMedia } from "./media.ts";
import {
  questionEditsSnapshot,
  replaceQuestionEdit,
} from "./question-edits.ts";
import type { StoredQuestionEdit } from "./question-edits.ts";
import { LANGUAGES } from "./types.ts";
import type { CustomQuestionDraft, Language, MediaId } from "./types.ts";
import { ulid } from "./ulid.ts";
import type { ParsedQuestionSet } from "./zip.ts";

const ANSWER_KEY = /^[a-t]$/u;

export interface ImportQuestionSetOptions {
  readonly language: Language;
  readonly now?: number | undefined;
}

export interface ImportedQuestionSetSummary {
  readonly imported: number;
  readonly restored: number;
  readonly edits: number;
  readonly categories: number;
}

interface NewCategory {
  readonly id: string;
  readonly labels: CategoryLabels;
}

interface CategoryPlan {
  readonly newCategories: readonly NewCategory[];
  readonly ids: readonly string[];
}

const allocateCategoryId = (store: Store, reserved: Set<string>): string => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = ulid();
    if (
      !isBuiltInCategory(candidate) &&
      !store.hasRow("categories", candidate) &&
      !reserved.has(candidate)
    ) {
      reserved.add(candidate);
      return candidate;
    }
  }
  throw new Error("Could not allocate a category id.");
};

const allocateQuestionId = (
  categoria: string,
  createdAt: number,
  index: number,
  store: Store
): string => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = `${categoria}-custom-${createdAt.toString(36)}-${index}-${ulid()}`;
    if (!store.hasRow("customQuestions", id)) {
      return id;
    }
  }
  throw new Error("Could not allocate a question id.");
};

const resolveMedia = async (
  drafts: readonly CustomQuestionDraft[],
  store: Store
): Promise<Map<Blob, MediaId>> => {
  const images = collectDraftImages(drafts);
  const entries = await Promise.all(
    images.map(async (image) => [image, await putMedia(image, store)] as const)
  );
  return new Map(entries);
};

const v2CategoryPlan = (set: ParsedQuestionSet, store: Store): CategoryPlan => {
  const defined = new Set(set.categories.map((category) => category.id));
  const newCategories: NewCategory[] = [];
  for (const category of set.categories) {
    if (isBuiltInCategory(category.id)) {
      continue;
    }
    if (store.hasRow("categories", category.id)) {
      continue;
    }
    newCategories.push({ id: category.id, labels: category.labels });
  }
  const ids = set.drafts.map((draft) => {
    const id = draft.categoria.trim().toLowerCase();
    if (isBuiltInCategory(id) || defined.has(id)) {
      return id;
    }
    throw new Error(`The category "${id}" is not defined in this set.`);
  });
  return { newCategories, ids };
};

const v1CategoryPlan = (
  set: ParsedQuestionSet,
  language: Language,
  store: Store
): CategoryPlan => {
  const byName = new Map<string, string>();
  const reserved = new Set<string>();
  const newCategories: NewCategory[] = [];
  const ids = set.drafts.map((draft) => {
    const name = draft.categoria.trim();
    if (isBuiltInCategory(name)) {
      return name.toLowerCase();
    }
    const existing = byName.get(name);
    if (existing !== undefined) {
      return existing;
    }
    const id = allocateCategoryId(store, reserved);
    byName.set(name, id);
    newCategories.push({ id, labels: { [language]: name } });
    return id;
  });
  return { newCategories, ids };
};

/**
 * Imports a parsed question set atomically. Everything is validated before
 * any category, question or hidden-state row is written.
 */
export const importQuestionSet = async (
  set: ParsedQuestionSet,
  store: Store,
  options: ImportQuestionSetOptions
): Promise<ImportedQuestionSetSummary> => {
  if (set.drafts.length === 0 && set.edits.length === 0) {
    throw new Error("Question set has no questions or edits.");
  }
  const plan =
    set.version === 1
      ? v1CategoryPlan(set, options.language, store)
      : v2CategoryPlan(set, store);

  const drafts = set.drafts.map((draft, index): CustomQuestionDraft => {
    const categoria = plan.ids[index] as string;
    const primaryLang = draft.primaryLang ?? primaryLanguageOfDraft(draft);
    for (const key of Object.keys(draft.ans)) {
      if (!ANSWER_KEY.test(key)) {
        throw new Error(`The answer key "${key}" is not between a and t.`);
      }
    }
    const normalized: CustomQuestionDraft = {
      categoria,
      correct: draft.correct,
      q: draft.q,
      ans: draft.ans,
      primaryLang,
    };
    validateDraft(normalized);
    return normalized;
  });

  const editDrafts = set.edits.map((edit) => {
    const categoria = edit.draft.categoria.trim().toLowerCase();
    if (!isBuiltInCategory(categoria)) {
      throw new Error(
        `The edit "${edit.id}" must belong to a built-in category.`
      );
    }
    const expected = builtInQuestionCategory(edit.id);
    if (expected === undefined) {
      throw new Error(`The built-in question "${edit.id}" does not exist.`);
    }
    if (expected !== categoria) {
      throw new Error(
        `The edit "${edit.id}" does not belong to the category "${categoria}".`
      );
    }
    const normalized: CustomQuestionDraft = {
      ...edit.draft,
      id: edit.id,
      categoria,
      primaryLang: edit.draft.primaryLang ?? primaryLanguageOfDraft(edit.draft),
    };
    validateDraft(normalized);
    return { ...edit, draft: normalized };
  });

  const hidden = hiddenCategoryIds(store);
  const referencedBuiltIns = new Set(
    [...drafts, ...editDrafts.map((edit) => edit.draft)].flatMap((draft) =>
      isBuiltInCategory(draft.categoria) ? [draft.categoria] : []
    )
  );
  const restored = [...referencedBuiltIns].filter((id) =>
    hidden.has(id)
  ).length;

  const mediaIds = await resolveMedia(
    [...drafts, ...editDrafts.map((edit) => edit.draft)],
    store
  );
  const now = options.now ?? Date.now();
  const questions: StoredCustomQuestion[] = drafts.map((draft, index) =>
    storedFromDraft({
      id: allocateQuestionId(draft.categoria, now, index, store),
      draft,
      createdAt: now,
      updatedAt: now,
      mediaIds,
    })
  );
  const existingEdits = new Map(
    questionEditsSnapshot(store).map((edit) => [edit.id, edit] as const)
  );
  const edits: StoredQuestionEdit[] = editDrafts.map((edit) => {
    const existing = existingEdits.get(edit.id);
    return storedFromDraft({
      id: edit.id,
      draft: edit.draft,
      createdAt: existing?.createdAt ?? edit.updatedAt ?? now,
      updatedAt: edit.updatedAt ?? now,
      mediaIds,
    });
  });

  store.transaction(() => {
    for (const category of plan.newCategories) {
      addCategory(category.labels, store, { id: category.id, now });
    }
    for (const question of questions) {
      store.setRow("customQuestions", question.id, questionRow(question));
      for (const lang of LANGUAGES) {
        const content = question.content[lang];
        if (content === undefined) {
          continue;
        }
        store.setRow(
          "customContent",
          customContentRowId(question.id, lang),
          contentRow(question.id, lang, content)
        );
      }
    }
    for (const edit of edits) {
      replaceQuestionEdit(store, edit);
    }
    for (const id of referencedBuiltIns) {
      restoreCategory(id, store);
    }
  });

  return {
    imported: questions.length,
    restored,
    edits: edits.length,
    categories: plan.newCategories.length,
  };
};
