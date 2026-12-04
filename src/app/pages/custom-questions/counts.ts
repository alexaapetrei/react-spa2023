import catego from "@/data/catego.json";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";

const CORPUS_COUNTS: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(catego).map(([id, questions]) => [
    id,
    Array.isArray(questions) ? questions.length : 0,
  ])
);

/** Questions bundled with the app for a built-in category. */
export const corpusQuestionCount = (id: string): number =>
  CORPUS_COUNTS[id] ?? 0;

/** Custom questions filed under each category. */
export const customQuestionCounts = (
  questions: readonly StoredCustomQuestion[]
) => {
  const counts: Record<string, number> = {};
  for (const question of questions) {
    counts[question.categoria] = (counts[question.categoria] ?? 0) + 1;
  }
  return counts;
};

/** Corpus questions plus custom questions filed under the category. */
export const categoryQuestionCount = (
  id: string,
  customCounts: Readonly<Record<string, number>>
): number => corpusQuestionCount(id) + (customCounts[id] ?? 0);
