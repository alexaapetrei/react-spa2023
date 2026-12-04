import type { Ans, Catego, Category, QuizContent } from "../../quiz-types.ts";
import type { Language } from "../types.ts";
import { normalizeSearchText } from "./search-text.ts";

export interface CorpusEntry {
  readonly id: string;
  readonly categoria: string;
  readonly text: string;
  readonly search: string;
}

export interface Corpus {
  readonly catego: Catego;
  readonly entries: readonly CorpusEntry[];
  readonly totals: ReadonlyMap<string, number>;
}

const loaders: Record<Language, () => Promise<{ default: Catego }>> = {
  ro: () => import("../../../data/catego.json"),
  en: () => import("../../../data/catego-en.json"),
  de: () => import("../../../data/catego-de.json"),
  hu: () => import("../../../data/catego-hu.json"),
};

const cache = new Map<Language, Promise<Corpus>>();

export const contentText = (
  value: QuizContent | undefined,
  lang: Language
): string => {
  if (typeof value === "string") {
    return value;
  }
  if (value === undefined) {
    return "";
  }
  return value.text[lang] ?? value.text.ro ?? "";
};

const answerText = (ans: Ans | undefined, lang: Language): string => {
  if (ans === undefined) {
    return "";
  }
  return Object.values(ans)
    .map((value) => contentText(value, lang))
    .join(" ");
};

const searchableText = (
  question: Category,
  categoria: string,
  lang: Language
): string =>
  normalizeSearchText(
    `${contentText(question.q, lang)} ${answerText(question.ans, lang)} ${categoria}`
  );

export const corpusFrom = (catego: Catego, language: Language): Corpus => {
  const entries: CorpusEntry[] = [];
  const totals = new Map<string, number>();

  for (const [categoria, questions] of Object.entries(catego)) {
    totals.set(categoria, questions.length);
    for (const question of questions) {
      entries.push({
        id: question.id,
        categoria,
        text: contentText(question.q, language),
        search: searchableText(question, categoria, language),
      });
    }
  }

  return { catego, entries, totals };
};

export const loadCorpus = (language: Language): Promise<Corpus> => {
  const existing = cache.get(language);
  if (existing !== undefined) {
    return existing;
  }
  const pending = loaders[language]().then((module) =>
    corpusFrom(module.default ?? {}, language)
  );
  cache.set(language, pending);
  pending.catch(() => cache.delete(language));
  return pending;
};

export const indexInCategory = (
  corpus: Corpus,
  categoria: string,
  id: string
): number => {
  const questions = corpus.catego[categoria] ?? [];
  return Math.max(
    0,
    questions.findIndex((question) => question.id === id)
  );
};
