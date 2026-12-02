import { loadCorpus } from "@/lib/db/corpus/corpus";
import type { Catego, LangKeys } from "@/lib/quiz-types";

export const loadCategoria = async (language: LangKeys): Promise<Catego> => {
  const corpus = await loadCorpus(language);
  return corpus.catego;
};

export const corpusSize = async (
  language: LangKeys = "ro"
): Promise<number> => {
  const corpus = await loadCorpus(language);
  return corpus.entries.length;
};
