import { seedCorpus } from "@/lib/db/corpus/seed";
import { customQuestionsSnapshot } from "@/lib/db/custom-questions";
import { corpusStore } from "@/lib/db/store";
import { isRecord } from "@/lib/db/types";
import type { SearchResult } from "@/lib/db/types";
import type { Category, Catego, LangKeys } from "@/lib/quiz-types";

let seeding: Promise<void> | undefined;

const ensureCorpus = (): Promise<void> => {
  seeding ??= (async (): Promise<void> => {
    try {
      await seedCorpus();
    } catch (error) {
      seeding = undefined;
      throw error;
    }
  })();
  return seeding;
};

interface CorpusContent {
  q?: unknown;
  ans?: unknown;
}

const readContent = (
  row: unknown,
  language: LangKeys
): CorpusContent | undefined => {
  if (!isRecord(row)) {
    return undefined;
  }
  const content = row[language];
  if (!isRecord(content)) {
    return undefined;
  }
  return content as CorpusContent;
};

export const loadCategoria = async (language: LangKeys): Promise<Catego> => {
  await ensureCorpus();

  const result: Catego = {};
  for (const [id, row] of Object.entries(corpusStore().getTable("questions"))) {
    const content = readContent(row, language);
    if (content === undefined) {
      continue;
    }
    if (typeof content.q !== "string") {
      continue;
    }
    if (typeof content.ans !== "object" || content.ans === null) {
      continue;
    }
    const { categoria } = row;
    if (typeof categoria !== "string" || categoria.length === 0) {
      continue;
    }

    const category: Category = {
      id: typeof row.id === "string" ? row.id : id,
      q: content.q,
      ans: content.ans as Record<string, string>,
      v: typeof row.correct === "string" ? row.correct : "",
    };
    if (typeof row.i === "number") {
      category.i = row.i;
    }

    (result[categoria] ??= []).push(category);
  }
  return result;
};

export const corpusSize = async (): Promise<number> => {
  await ensureCorpus();
  return Object.keys(corpusStore().getTable("questions")).length;
};

let corpusNumbers: Map<string, number> | undefined;
let corpusTotals: Map<string, number> | undefined;

const buildCorpusNumbers = (): void => {
  const numbers = new Map<string, number>();
  const totals = new Map<string, number>();
  for (const [rowId, row] of Object.entries(
    corpusStore().getTable("questions")
  )) {
    const categoria = typeof row.categoria === "string" ? row.categoria : "";
    const id = typeof row.id === "string" ? row.id : rowId;
    const seen = totals.get(categoria) ?? 0;
    numbers.set(id, seen);
    totals.set(categoria, seen + 1);
  }
  corpusNumbers = numbers;
  corpusTotals = totals;
};

export const questionNumber = (result: SearchResult): number => {
  if (corpusNumbers === undefined || corpusTotals === undefined) {
    buildCorpusNumbers();
  }
  if (result.source === "corpus") {
    return corpusNumbers?.get(result.id) ?? 0;
  }
  const offset = corpusTotals?.get(result.categoria) ?? 0;
  const position = customQuestionsSnapshot().findIndex(
    (question) =>
      question.categoria === result.categoria && question.id === result.id
  );
  return offset + Math.max(0, position);
};
