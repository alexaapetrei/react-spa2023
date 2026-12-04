import type { Store } from "tinybase";

import {
  contentFromRow,
  contentRow,
  metaFromRow,
  primaryLanguageOfContent,
  questionRow,
} from "./custom-question-codec.ts";
import type { StoredCustomQuestion } from "./custom-question-codec.ts";
import { customContentRowId } from "./keys.ts";
import { LANGUAGES, isRecord } from "./types.ts";

export const isStoredQuestion = (
  value: unknown
): value is StoredCustomQuestion =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.categoria === "string" &&
  isRecord(value.content);

export interface StoredQuestionTables {
  readonly meta: string;
  readonly content: string;
}

const compareQuestions = (
  left: StoredCustomQuestion,
  right: StoredCustomQuestion
): number => {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt - right.createdAt;
  }
  if (left.id === right.id) {
    return 0;
  }
  return left.id < right.id ? -1 : 1;
};

export const storedQuestionsIn = (
  store: Store,
  tables: StoredQuestionTables
): readonly StoredCustomQuestion[] => {
  const questions = new Map<string, StoredCustomQuestion>();
  const storedPrimary = new Map<string, StoredCustomQuestion["primaryLang"]>();
  for (const [rowId, row] of Object.entries(store.getTable(tables.meta))) {
    const meta = metaFromRow(row);
    if (meta === undefined) {
      continue;
    }
    questions.set(rowId, {
      id: rowId,
      ...meta,
      primaryLang: meta.primaryLang ?? "ro",
      content: {},
    });
    if (meta.primaryLang !== undefined) {
      storedPrimary.set(rowId, meta.primaryLang);
    }
  }
  if (questions.size === 0) {
    return [];
  }
  for (const [rowId, row] of Object.entries(store.getTable(tables.content))) {
    const decoded = contentFromRow(rowId, row);
    if (decoded === undefined) {
      continue;
    }
    const question = questions.get(decoded.questionId);
    if (question === undefined) {
      continue;
    }
    question.content[decoded.lang] = decoded.content;
  }
  for (const [id, question] of questions) {
    question.primaryLang =
      storedPrimary.get(id) ?? primaryLanguageOfContent(question.content);
  }
  return [...questions.values()].toSorted(compareQuestions);
};

export const writeStoredQuestion = (
  store: Store,
  tables: StoredQuestionTables,
  question: StoredCustomQuestion
): void => {
  store.setRow(tables.meta, question.id, questionRow(question));
  for (const lang of LANGUAGES) {
    const content = question.content[lang];
    if (content === undefined) {
      continue;
    }
    store.setRow(
      tables.content,
      customContentRowId(question.id, lang),
      contentRow(question.id, lang, content)
    );
  }
};

export const deleteStoredQuestion = (
  store: Store,
  tables: StoredQuestionTables,
  id: string
): void => {
  store.delRow(tables.meta, id);
  for (const lang of LANGUAGES) {
    store.delRow(tables.content, customContentRowId(id, lang));
  }
};
