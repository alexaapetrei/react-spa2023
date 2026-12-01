import type { Category, Catego, LangKeys } from "@/lib/quiz-types";
import { seedCorpus } from "@/lib/db/corpus/seed";
import { corpusStore } from "@/lib/db/store";

let seeding: Promise<void> | undefined;

const ensureCorpus = (): Promise<void> => {
  seeding ??= seedCorpus().then(
    () => undefined,
    (error: unknown) => {
      seeding = undefined;
      throw error;
    },
  );
  return seeding;
};

type CorpusContent = { q?: unknown; ans?: unknown };

const readContent = (
  row: Record<string, unknown>,
  language: LangKeys,
): CorpusContent | undefined => {
  const content = row[language];
  if (typeof content !== "object" || content === null) return undefined;
  return content as CorpusContent;
};

export const loadCategoria = async (language: LangKeys): Promise<Catego> => {
  await ensureCorpus();

  const result: Catego = {};
  for (const [id, row] of Object.entries(corpusStore().getTable("questions"))) {
    const content = readContent(row, language);
    if (content === undefined) continue;
    if (typeof content.q !== "string") continue;
    if (typeof content.ans !== "object" || content.ans === null) continue;
    const categoria = row.categoria;
    if (typeof categoria !== "string" || categoria.length === 0) continue;

    const category: Category = {
      id: typeof row.id === "string" ? row.id : id,
      q: content.q,
      ans: content.ans as Record<string, string>,
      v: typeof row.correct === "string" ? row.correct : "",
    };
    if (typeof row.i === "number") category.i = row.i;

    (result[categoria] ??= []).push(category);
  }
  return result;
};

export const corpusSize = async (): Promise<number> => {
  await ensureCorpus();
  return Object.keys(corpusStore().getTable("questions")).length;
};
