import { Context, Effect, Layer, Queue, Stream } from "effect";
import type { MergeableStore, Store } from "tinybase";

import { Categories } from "@/app/queries/Categories.ts";
import { CategoryCountsQuery } from "@/app/queries/CategoryCounts.ts";
import { CustomQuestions } from "@/app/queries/CustomQuestions.ts";
import { LastCategory } from "@/app/queries/LastCategory.ts";
import { Progress } from "@/app/queries/Progress.ts";
import { QuestionEdits } from "@/app/queries/QuestionEdits.ts";
import {
  loadBuiltinImage,
  loadBuiltinQuestions,
} from "@/lib/db/builtin-corpus";
import type { BuiltinQuestion } from "@/lib/db/builtin-corpus";
import { categoriesSnapshot } from "@/lib/db/categories";
import {
  categoryDeleteCounts as countsForCategory,
  deleteCategory as deleteCategoryCascade,
} from "@/lib/db/category-delete";
import type { CategoryDeleteCounts } from "@/lib/db/category-delete";
import { mapConcurrent } from "@/lib/db/concurrency";
import { correctKeys, draftFromStored } from "@/lib/db/custom-question-codec";
import type {
  StoredAnswerContent,
  StoredQuestionContent,
} from "@/lib/db/custom-question-codec";
import {
  addCustomQuestion,
  addCustomQuestions,
  customQuestionsSnapshot,
  removeCustomQuestion,
  restoreCustomQuestion,
  updateCustomQuestion,
} from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { importQuestionSet } from "@/lib/db/import-question-set";
import type { ImportedQuestionSetSummary } from "@/lib/db/import-question-set";
import { getMedia, putMedia } from "@/lib/db/media";
import {
  clearAllProgress,
  clearCategory,
  recordAnswer,
} from "@/lib/db/progress";
import {
  questionEditsSnapshot,
  removeQuestionEdit,
  restoreQuestionEdit,
  saveQuestionEdit,
} from "@/lib/db/question-edits";
import type { StoredQuestionEdit } from "@/lib/db/question-edits";
import { LANGUAGES } from "@/lib/db/types";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "@/lib/db/types";
import { buildQuestionSetZip } from "@/lib/db/zip";
import type {
  ExportableBuiltin,
  ExportableBuiltinLanguage,
  ParsedQuestionSet,
} from "@/lib/db/zip";

import { UserStore } from "./user-store.ts";

export interface AnswerInput {
  readonly id: string;
  readonly correct: boolean;
}

export interface QuestionSetImport {
  readonly set: ParsedQuestionSet;
  readonly language: Language;
}

export type ImportResult = ImportedQuestionSetSummary | number;

export interface UserDataShape {
  readonly mediaUrl: (id: MediaId) => Stream.Stream<string | undefined>;
  readonly uploadImage: (blob: Blob) => Effect.Effect<MediaId>;
  readonly recordAnswer: (input: AnswerInput) => Effect.Effect<void>;
  readonly resetProgress: (categoria: string) => Effect.Effect<void>;
  readonly resetAllProgress: () => Effect.Effect<void>;
  readonly saveCustomQuestion: (
    draft: CustomQuestionDraft
  ) => Effect.Effect<StoredCustomQuestion>;
  readonly deleteCustomQuestion: (id: string) => Effect.Effect<void>;
  readonly restoreCustomQuestion: (
    question: StoredCustomQuestion
  ) => Effect.Effect<void>;
  readonly saveQuestionEdit: (
    draft: CustomQuestionDraft
  ) => Effect.Effect<StoredQuestionEdit>;
  readonly deleteQuestionEdit: (id: string) => Effect.Effect<void>;
  readonly restoreQuestionEdit: (
    edit: StoredQuestionEdit
  ) => Effect.Effect<void>;
  readonly categoryDeleteCounts?: (
    id: string
  ) => Effect.Effect<CategoryDeleteCounts>;
  readonly deleteCategory?: (id: string) => Effect.Effect<CategoryDeleteCounts>;
  readonly importSet: (
    input: readonly CustomQuestionDraft[] | QuestionSetImport
  ) => Effect.Effect<ImportResult>;
  readonly exportSet: (options?: {
    readonly scope?: QuestionSetExportScope;
  }) => Effect.Effect<Blob>;
}

export type QuestionSetExportScope = "all" | "custom";

const exportContent = async (
  content: StoredAnswerContent,
  language: Language
): Promise<CustomQuestionContent> => {
  const image =
    content.imageId === undefined ? undefined : await getMedia(content.imageId);
  return image === undefined
    ? { text: { [language]: content.text } }
    : { text: { [language]: content.text }, image };
};

const builtinLanguageExport = async (
  content: StoredQuestionContent,
  correct: string,
  language: Language
): Promise<ExportableBuiltinLanguage> => ({
  correct: correctKeys(correct),
  question: await exportContent(content.q, language),
  answers: Object.fromEntries(
    await Promise.all(
      Object.entries(content.ans).map(
        async ([key, answer]) =>
          [key, await exportContent(answer, language)] as const
      )
    )
  ),
});

const builtinLanguages = async (
  builtin: BuiltinQuestion,
  edit: StoredQuestionEdit | undefined
): Promise<Partial<Record<Language, ExportableBuiltinLanguage>>> => {
  const entries = await Promise.all(
    LANGUAGES.map(
      async (
        language
      ): Promise<
        readonly [Language, ExportableBuiltinLanguage] | undefined
      > => {
        const content = edit?.content[language];
        if (content !== undefined && edit !== undefined) {
          const value = await builtinLanguageExport(
            content,
            content.correct ?? edit.v,
            language
          );
          return [language, value] as const;
        }
        const corpus = builtin.languages[language];
        if (corpus === undefined) {
          return undefined;
        }
        return [
          language,
          {
            correct: corpus.correct,
            question: { text: { [language]: corpus.text } },
            answers: Object.fromEntries(
              Object.entries(corpus.answers).map(([key, text]) => [
                key,
                { text: { [language]: text } },
              ])
            ),
          },
        ] as const;
      }
    )
  );
  return Object.fromEntries(
    entries.filter(
      (entry): entry is readonly [Language, ExportableBuiltinLanguage] =>
        entry !== undefined
    )
  );
};

const builtinExports = async (
  edits: readonly StoredQuestionEdit[],
  visible: ReadonlySet<string>
): Promise<ExportableBuiltin[]> => {
  const builtins = await loadBuiltinQuestions();
  const editById = new Map(edits.map((edit) => [edit.id, edit] as const));
  const exported = await mapConcurrent(
    builtins.filter((builtin) => visible.has(builtin.categoria)),
    8,
    async (builtin): Promise<ExportableBuiltin | undefined> => {
      const languages = await builtinLanguages(
        builtin,
        editById.get(builtin.id)
      );
      if (Object.keys(languages).length === 0) {
        return undefined;
      }
      const image = await loadBuiltinImage(
        builtin.categoria,
        builtin.imageIndex
      );
      const base = {
        id: builtin.id,
        categoria: builtin.categoria,
        languages,
      };
      return image === undefined ? base : { ...base, image };
    }
  );
  return exported.filter(
    (entry): entry is ExportableBuiltin => entry !== undefined
  );
};

const createMediaUrl = (id: MediaId): Stream.Stream<string | undefined> =>
  Stream.callback<string | undefined>((queue) =>
    Effect.gen(function* publishMediaUrl() {
      const url = yield* Effect.promise(
        async (): Promise<string | undefined> => {
          try {
            const blob = await getMedia(id);
            return blob === undefined ? undefined : URL.createObjectURL(blob);
          } catch {
            return undefined;
          }
        }
      );
      if (url !== undefined) {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            URL.revokeObjectURL(url);
          })
        );
      }
      Queue.offerUnsafe(queue, url);
      yield* Effect.never;
    })
  );

const saveQuestion = (
  store: Store,
  draft: CustomQuestionDraft
): Effect.Effect<StoredCustomQuestion> =>
  Effect.promise(async () => {
    if (draft.id === undefined) {
      return await addCustomQuestion(draft, store);
    }
    const updated = await updateCustomQuestion(draft.id, draft, store);
    if (updated === undefined) {
      throw new Error(`No custom question with the id "${draft.id}".`);
    }
    return updated;
  });

const isQuestionSetImport = (
  input: readonly CustomQuestionDraft[] | QuestionSetImport
): input is QuestionSetImport => !Array.isArray(input);

export const createUserData = (store: Store): UserDataShape => ({
  mediaUrl: createMediaUrl,
  uploadImage: (blob) => Effect.promise(() => putMedia(blob, store)),
  recordAnswer: (input) =>
    Effect.sync(() => {
      recordAnswer(input.id, input.correct, store);
    }),
  resetProgress: (categoria) =>
    Effect.sync(() => {
      clearCategory(categoria, store);
    }),
  resetAllProgress: () =>
    Effect.sync(() => {
      clearAllProgress(store);
    }),
  saveCustomQuestion: (draft) => saveQuestion(store, draft),
  deleteCustomQuestion: (id) =>
    Effect.promise(() => removeCustomQuestion(id, store)),
  restoreCustomQuestion: (question) =>
    Effect.sync(() => {
      restoreCustomQuestion(question, store);
    }),
  saveQuestionEdit: (draft) =>
    Effect.promise(async () => await saveQuestionEdit(draft, store)),
  deleteQuestionEdit: (id) =>
    Effect.sync(() => {
      removeQuestionEdit(id, store);
    }),
  restoreQuestionEdit: (edit) =>
    Effect.sync(() => {
      restoreQuestionEdit(edit, store);
    }),
  categoryDeleteCounts: (id) => Effect.sync(() => countsForCategory(id, store)),
  deleteCategory: (id) =>
    Effect.promise(async () => await deleteCategoryCascade(id, store)),
  importSet: (input) =>
    Effect.promise(async () => {
      if (!isQuestionSetImport(input)) {
        const added = await addCustomQuestions(input, store);
        return added.length;
      }
      return await importQuestionSet(input.set, store, {
        language: input.language,
      });
    }),
  exportSet: (options) =>
    Effect.promise(async () => {
      const storedQuestions = customQuestionsSnapshot(store);
      const categories = categoriesSnapshot(store);
      if ((options?.scope ?? "all") === "custom") {
        const drafts = await Promise.all(storedQuestions.map(draftFromStored));
        const customCategories = categories.filter(
          (category) => !category.builtIn
        );
        return await buildQuestionSetZip(drafts, customCategories, [], []);
      }
      const storedEdits = questionEditsSnapshot(store);
      const visible = new Set(categories.map((category) => category.id));
      const drafts = await Promise.all(
        storedQuestions
          .filter((question) => visible.has(question.categoria))
          .map(draftFromStored)
      );
      const builtins = await builtinExports(storedEdits, visible);
      return await buildQuestionSetZip(drafts, categories, [], builtins);
    }),
});

export class UserData extends Context.Service<UserData, UserDataShape>()(
  "UserData"
) {
  static readonly layer: Layer.Layer<
    | UserData
    | Progress
    | CustomQuestions
    | Categories
    | CategoryCountsQuery
    | LastCategory
    | QuestionEdits,
    never,
    UserStore
  > = Layer.mergeAll(
    Layer.effect(
      UserData,
      Effect.gen(function* createUserDataService() {
        const store = yield* UserStore;
        return createUserData(store);
      })
    ),
    Progress.layer,
    CustomQuestions.layer,
    Categories.layer,
    CategoryCountsQuery.layer,
    LastCategory.layer,
    QuestionEdits.layer
  );

  static layerFor(
    store: MergeableStore
  ): Layer.Layer<
    | UserData
    | Progress
    | CustomQuestions
    | Categories
    | CategoryCountsQuery
    | LastCategory
    | QuestionEdits
  > {
    return UserData.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}
