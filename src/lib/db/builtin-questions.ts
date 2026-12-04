import catego from "@/data/catego.json";

const BUILT_IN_QUESTION_CATEGORIES: ReadonlyMap<string, string> = new Map(
  Object.entries(catego).flatMap(([categoria, questions]) =>
    Array.isArray(questions)
      ? questions.flatMap((question) =>
          typeof question.id === "string"
            ? [[question.id, categoria] as const]
            : []
        )
      : []
  )
);

export const builtInQuestionCategory = (id: string): string | undefined =>
  BUILT_IN_QUESTION_CATEGORIES.get(id);

export const isBuiltInQuestionId = (id: string): boolean =>
  BUILT_IN_QUESTION_CATEGORIES.has(id);
