import { Context, Effect, Layer, Queue, Stream } from "effect";
import type { MergeableStore, Store } from "tinybase";

import { Categories } from "@/app/queries/Categories.ts";
import { CategoryCountsQuery } from "@/app/queries/CategoryCounts.ts";
import { CustomQuestions } from "@/app/queries/CustomQuestions.ts";
import { Progress } from "@/app/queries/Progress.ts";
import { QuestionEdits } from "@/app/queries/QuestionEdits.ts";
import { categoriesSnapshot } from "@/lib/db/categories";
import {
  categoryDeleteCounts as countsForCategory,
  deleteCategory as deleteCategoryCascade,
} from "@/lib/db/category-delete";
import type { CategoryDeleteCounts } from "@/lib/db/category-delete";
import { draftFromStored } from "@/lib/db/custom-question-codec";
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
import type { CustomQuestionDraft, Language, MediaId } from "@/lib/db/types";
import { buildQuestionSetZip } from "@/lib/db/zip";
import type { ParsedQuestionSet } from "@/lib/db/zip";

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
  readonly exportSet: () => Effect.Effect<Blob>;
}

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

const createUserData = (store: Store): UserDataShape => ({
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
    Effect.promise(() => saveQuestionEdit(draft, store)),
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
    Effect.promise(() => deleteCategoryCascade(id, store)),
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
  exportSet: () =>
    Effect.promise(async () => {
      const storedQuestions = customQuestionsSnapshot(store);
      const storedEdits = questionEditsSnapshot(store);
      const categories = categoriesSnapshot(store);
      const drafts = await Promise.all(storedQuestions.map(draftFromStored));
      const edits = await Promise.all(
        storedEdits.map(async (edit) => ({
          id: edit.id,
          updatedAt: edit.updatedAt,
          draft: await draftFromStored(edit),
        }))
      );
      return await buildQuestionSetZip(drafts, categories, edits);
    }),
});

export class UserData extends Context.Service<UserData, UserDataShape>()(
  "UserData"
) {
  static readonly layer = Layer.mergeAll(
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
    | QuestionEdits
  > {
    return UserData.layer.pipe(Layer.provide(UserStore.layerFor(store)));
  }
}
