import corpusLanguages from "@/data/corpus-languages.json";

import { LANGUAGES } from "../types.ts";
import type { Language } from "../types.ts";

const byCategory: Readonly<Record<string, readonly string[]>> = corpusLanguages;

export const corpusLanguagesOf = (categoria: string): readonly Language[] => {
  const languages = byCategory[categoria] ?? [];
  return LANGUAGES.filter((language) => languages.includes(language));
};
