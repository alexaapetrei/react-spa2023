import type { TablesSchema, ValuesSchema } from "tinybase";

import { LANGUAGES } from "./types.ts";

export const CORPUS_SCHEMA_VERSION = 1;

export const USER_SCHEMA_VERSION = 1;

export const DATASET_VERSION = 1;

export const corpusTablesSchema: TablesSchema = {
  questions: {
    id: { type: "string" },
    categoria: { type: "string" },
    correct: { type: "string" },
    i: { type: "number", allowNull: true },
    ro: { type: "object" },
    en: { type: "object" },
    de: { type: "object" },
    hu: { type: "object" },
    search: { type: "string" },
  },
};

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
  },
  customContent: {
    questionId: { type: "string" },
    lang: { enum: [...LANGUAGES] },
    text: { type: "string" },
    answers: { type: "object" },
    search: { type: "string" },
    imageId: { type: "string", allowNull: true },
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
  datasetVersion: { type: "number", default: 0 },
  lang: { type: "string", default: "ro" },
  legacyMigrationVersion: { type: "number", default: 0 },
  lastCategoria: { type: "string", default: "" },
};
