import type { Row } from "tinybase";

import type { Ans, Catego, Category, QuizContent } from "../../quiz-types.ts";
import { LANGUAGES } from "../types.ts";
import type { Language } from "../types.ts";
import { normalizeSearchText } from "./search-text.ts";

export interface CorpusContent {
  q: string;
  ans: Record<string, string>;
}

export interface CorpusRow {
  id: string;
  categoria: string;
  correct: string;
  i?: number;
  ro: CorpusContent;
  en: CorpusContent;
  de: CorpusContent;
  hu: CorpusContent;
  search: string;
}

export type CorpusSources = Record<Language, Catego>;

interface IndexedQuestion {
  categoria: string;
  question: Category;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const contentText = (
  value: QuizContent | undefined,
  lang: Language
): string => {
  if (typeof value === "string") {
    return value;
  }
  if (value === undefined) {
    return "";
  }
  const { text } = value;
  return text[lang] ?? text.ro ?? "";
};

const contentAnswers = (
  ans: Ans | undefined,
  lang: Language
): Record<string, string> => {
  if (ans === undefined) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(ans).map(([key, value]) => [key, contentText(value, lang)])
  );
};

const indexSource = (
  catego: Catego | undefined
): Map<string, IndexedQuestion> => {
  const index = new Map<string, IndexedQuestion>();
  if (catego === undefined) {
    return index;
  }
  for (const [categoria, questions] of Object.entries(catego)) {
    for (const question of questions) {
      if (!index.has(question.id)) {
        index.set(question.id, { categoria, question });
      }
    }
  }
  return index;
};

const searchParts = (row: CorpusRow): string[] => {
  const parts: string[] = [];
  for (const lang of LANGUAGES) {
    parts.push(row[lang].q, ...Object.values(row[lang].ans));
  }
  parts.push(row.categoria);
  return parts;
};

const buildRow = (
  id: string,
  categoria: string,
  indexes: Record<Language, Map<string, IndexedQuestion>>
): CorpusRow => {
  const canonical =
    indexes.ro.get(id) ??
    indexes.en.get(id) ??
    indexes.de.get(id) ??
    indexes.hu.get(id);
  if (canonical === undefined) {
    throw new Error(`Corpus question ${id} has no source entry.`);
  }

  const content = {} as Record<Language, CorpusContent>;
  for (const lang of LANGUAGES) {
    const entry = indexes[lang].get(id) ?? canonical;
    content[lang] = {
      q: contentText(entry.question.q, lang),
      ans: contentAnswers(entry.question.ans, lang),
    };
  }

  const row: CorpusRow = {
    id,
    categoria,
    correct: canonical.question.v.replaceAll(",", ""),
    ro: content.ro,
    en: content.en,
    de: content.de,
    hu: content.hu,
    search: "",
  };
  if (typeof canonical.question.i === "number") {
    row.i = canonical.question.i;
  }
  row.search = normalizeSearchText(searchParts(row).join(" "));
  return row;
};

export const buildCorpusRows = (sources: CorpusSources): CorpusRow[] => {
  const indexes = {} as Record<Language, Map<string, IndexedQuestion>>;
  for (const lang of LANGUAGES) {
    indexes[lang] = indexSource(sources[lang]);
  }

  const order: { id: string; categoria: string }[] = [];
  const seen = new Set<string>();
  for (const lang of LANGUAGES) {
    for (const [categoria, questions] of Object.entries(sources[lang] ?? {})) {
      for (const question of questions) {
        if (seen.has(question.id)) {
          continue;
        }
        seen.add(question.id);
        order.push({ id: question.id, categoria });
      }
    }
  }

  return order.map(({ id, categoria }) => buildRow(id, categoria, indexes));
};

const isContent = (value: unknown): value is CorpusContent => {
  if (!isRecord(value) || typeof value.q !== "string" || !isRecord(value.ans)) {
    return false;
  }
  return Object.values(value.ans).every((answer) => typeof answer === "string");
};

export const isCorpusRow = (value: unknown): value is CorpusRow => {
  if (!isRecord(value)) {
    return false;
  }
  const languagesValid = LANGUAGES.every((lang) => isContent(value[lang]));
  return (
    typeof value.id === "string" &&
    typeof value.categoria === "string" &&
    typeof value.correct === "string" &&
    typeof value.search === "string" &&
    (value.i === undefined || typeof value.i === "number") &&
    languagesValid
  );
};

export const toRowCells = (row: CorpusRow): Row => {
  const cells: Row = {
    id: row.id,
    categoria: row.categoria,
    correct: row.correct,
    ro: row.ro,
    en: row.en,
    de: row.de,
    hu: row.hu,
    search: row.search,
  };
  if (typeof row.i === "number") {
    cells.i = row.i;
  }
  return cells;
};
