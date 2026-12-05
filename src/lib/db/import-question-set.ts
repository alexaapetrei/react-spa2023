import type { Store } from "tinybase";

import type { CategoryLabels } from "../categories.ts";
import { loadBuiltinImage, loadBuiltinQuestionMap } from "./builtin-corpus.ts";
import type { BuiltinLanguage } from "./builtin-corpus.ts";
import { builtInQuestionCategory } from "./builtin-questions.ts";
import { hiddenCategoryIds, isBuiltInCategory } from "./categories.ts";
import { addCategory } from "./category-write.ts";
import { mapConcurrent } from "./concurrency.ts";
import {
  collectDraftImages,
  contentRow,
  primaryLanguageOfDraft,
  questionRow,
  storedFromDraft,
  validateDraft,
} from "./custom-question-codec.ts";
import type {
  StoredCustomQuestion,
  StoredQuestionContent,
} from "./custom-question-codec.ts";
import { restoreCategory } from "./hidden-categories.ts";
import { customContentRowId } from "./keys.ts";
import { putMedia } from "./media.ts";
import {
  questionEditsSnapshot,
  removeQuestionEdit,
  replaceQuestionEdit,
} from "./question-edits.ts";
import type { StoredQuestionEdit } from "./question-edits.ts";
import { LANGUAGES } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "./types.ts";
import { ulid } from "./ulid.ts";
import type {
  ParsedBuiltin,
  ParsedBuiltinLanguage,
  ParsedQuestionSet,
} from "./zip.ts";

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

const builtinText = (
  content: CustomQuestionContent,
  language: Language
): string => content.text[language] ?? "";

const sameBuiltinLanguage = (
  incoming: ParsedBuiltinLanguage,
  bundled: BuiltinLanguage,
  language: Language
): boolean => {
  if (builtinText(incoming.q, language) !== bundled.text) {
    return false;
  }
  if (incoming.correct.join("") !== bundled.correct.join("")) {
    return false;
  }
  const incomingKeys = Object.keys(incoming.ans);
  const bundledKeys = Object.keys(bundled.answers);
  if (incomingKeys.length !== bundledKeys.length) {
    return false;
  }
  return incomingKeys.every(
    (key) =>
      Object.hasOwn(bundled.answers, key) &&
      incoming.ans[key]?.image === undefined &&
      builtinText(incoming.ans[key], language) === bundled.answers[key]
  );
};

const storedBuiltinContent = async (
  content: ParsedBuiltinLanguage,
  language: Language,
  store: Store,
  image: Blob | undefined
): Promise<StoredQuestionContent> => {
  const qImage = image === undefined ? undefined : await putMedia(image, store);
  const answers = await Promise.all(
    Object.entries(content.ans).map(async ([key, answer]) => {
      const imageId =
        answer.image === undefined
          ? undefined
          : await putMedia(answer.image, store);
      const stored: StoredQuestionContent["ans"][string] = {
        text: builtinText(answer, language),
      };
      if (imageId !== undefined) {
        stored.imageId = imageId;
      }
      return [key, stored] as const;
    })
  );
  const q: StoredQuestionContent["q"] = {
    text: builtinText(content.q, language),
  };
  if (qImage !== undefined) {
    q.imageId = qImage;
  }
  return {
    q,
    ans: Object.fromEntries(answers),
    correct: content.correct.join(""),
  };
};

const sameImage = async (
  left: Blob | undefined,
  right: Blob | undefined
): Promise<boolean> => {
  if (left === right) {
    return true;
  }
  if (left === undefined || right === undefined || left.size !== right.size) {
    return false;
  }
  const [leftBytes, rightBytes] = await Promise.all([
    left.arrayBuffer(),
    right.arrayBuffer(),
  ]);
  const leftView = new Uint8Array(leftBytes);
  const rightView = new Uint8Array(rightBytes);
  return leftView.every((byte, index) => byte === rightView[index]);
};

interface BuiltinImportPlan {
  readonly writes: readonly StoredQuestionEdit[];
  readonly removals: readonly string[];
}

const planBuiltinEdits = async (
  builtins: readonly ParsedBuiltin[],
  store: Store,
  now: number,
  extraExisting: ReadonlyMap<string, StoredQuestionEdit>
): Promise<BuiltinImportPlan> => {
  const corpus = await loadBuiltinQuestionMap();
  const existing = new Map(questionEditsSnapshot(store).map((e) => [e.id, e]));
  for (const [id, edit] of extraExisting) {
    existing.set(id, edit);
  }
  const plans = await mapConcurrent(builtins, 8, async (builtin) => {
    const bundled = corpus.get(builtin.id);
    if (bundled === undefined) {
      throw new Error(`The built-in question "${builtin.id}" does not exist.`);
    }
    const existingEdit = existing.get(builtin.id);
    const bundledImage = await loadBuiltinImage(
      bundled.categoria,
      bundled.imageIndex
    );
    const languageEntries = await Promise.all(
      LANGUAGES.map(
        async (
          language
        ): Promise<readonly [Language, StoredQuestionContent] | undefined> => {
          const incoming = builtin.languages[language];
          if (incoming === undefined) {
            return undefined;
          }
          const bundledLanguage = bundled.languages[language];
          const image = incoming.q.image ?? builtin.image;
          const sameContent =
            bundledLanguage !== undefined &&
            sameBuiltinLanguage(incoming, bundledLanguage, language);
          if (sameContent && (await sameImage(image, bundledImage))) {
            return undefined;
          }
          return [
            language,
            await storedBuiltinContent(incoming, language, store, image),
          ] as const;
        }
      )
    );
    const content: Partial<Record<Language, StoredQuestionContent>> = {};
    for (const entry of languageEntries) {
      if (entry !== undefined) {
        const [language, stored] = entry;
        content[language] = stored;
      }
    }
    if (Object.keys(content).length === 0) {
      return existingEdit === undefined ? undefined : { remove: builtin.id };
    }
    const primaryLang =
      LANGUAGES.find((language) => content[language] !== undefined) ?? "ro";
    return {
      write: {
        id: builtin.id,
        categoria: builtin.categoria,
        primaryLang,
        v: content[primaryLang]?.correct ?? "",
        createdAt: existingEdit?.createdAt ?? now,
        updatedAt: now,
        content,
      } satisfies StoredQuestionEdit,
    };
  });
  const writes: StoredQuestionEdit[] = [];
  const removals: string[] = [];
  for (const plan of plans) {
    if (plan === undefined) {
      continue;
    }
    if ("write" in plan) {
      writes.push(plan.write);
    } else {
      removals.push(plan.remove);
    }
  }
  return { writes, removals };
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
  if (
    set.drafts.length === 0 &&
    set.edits.length === 0 &&
    set.builtins.length === 0
  ) {
    throw new Error("Question set has no questions or edits.");
  }
  const plan =
    set.version === 1
      ? v1CategoryPlan(set, options.language, store)
      : v2CategoryPlan(set, store);

  const drafts = set.drafts.map((draft, index): CustomQuestionDraft => {
    const categoria = plan.ids[index];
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
  const builtinPlan = await planBuiltinEdits(
    set.builtins,
    store,
    now,
    new Map(edits.map((edit) => [edit.id, edit] as const))
  );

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
    for (const edit of builtinPlan.writes) {
      replaceQuestionEdit(store, edit);
    }
    for (const id of builtinPlan.removals) {
      removeQuestionEdit(id, store);
    }
    for (const id of referencedBuiltIns) {
      restoreCategory(id, store);
    }
  });

  return {
    imported: questions.length,
    restored,
    edits: edits.length + builtinPlan.writes.length,
    categories: plan.newCategories.length,
  };
};
