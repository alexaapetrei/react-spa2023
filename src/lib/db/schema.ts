import type { TablesSchema, ValuesSchema } from "tinybase";

import { LANGUAGES } from "./types.ts";

export const USER_SCHEMA_VERSION = 4;

export const userTablesSchema: TablesSchema = {
  progress: {
    questionId: { type: "string" },
    categoria: { type: "string" },
    verdict: { enum: ["correct", "wrong"] },
    answeredAt: { type: "number" },
    attempts: { type: "number" },
  },
  customQuestions: {
    categoria: { type: "string" },
    correct: { type: "string" },
    createdAt: { type: "number" },
    updatedAt: { type: "number" },
    primaryLang: { enum: [...LANGUAGES] },
  },
  categories: {
    labelRo: { type: "string" },
    labelEn: { type: "string" },
    labelDe: { type: "string" },
    labelHu: { type: "string" },
    createdAt: { type: "number" },
    updatedAt: { type: "number" },
  },
  hiddenCategories: {
    hiddenAt: { type: "number" },
  },
  customContent: {
    questionId: { type: "string" },
    lang: { enum: [...LANGUAGES] },
    text: { type: "string" },
    answers: { type: "object" },
    search: { type: "string" },
    imageId: { type: "string", allowNull: true },
    correct: { type: "string" },
  },
  questionEdits: {
    categoria: { type: "string" },
    primaryLang: { enum: [...LANGUAGES] },
    correct: { type: "string" },
    createdAt: { type: "number" },
    updatedAt: { type: "number" },
  },
  questionEditContent: {
    questionId: { type: "string" },
    lang: { enum: [...LANGUAGES] },
    text: { type: "string" },
    answers: { type: "object" },
    search: { type: "string" },
    imageId: { type: "string", allowNull: true },
    correct: { type: "string" },
  },
  media: {
    mime: { type: "string" },
    bytes: { type: "number" },
    width: { type: "number" },
    height: { type: "number" },
    createdAt: { type: "number" },
  },
};

export const userValuesSchema: ValuesSchema = {
  schemaVersion: { type: "number", default: USER_SCHEMA_VERSION },
  lang: { type: "string", default: "ro" },
  legacyMigrationVersion: { type: "number", default: 0 },
  lastCategoria: { type: "string", default: "" },
};
