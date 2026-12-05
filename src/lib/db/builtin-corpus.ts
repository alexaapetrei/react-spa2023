import { contentText, loadCorpus } from "./corpus/corpus.ts";
import { correctKeys } from "./custom-question-codec.ts";
import { LANGUAGES } from "./types.ts";
import type { Language } from "./types.ts";

export interface BuiltinLanguage {
  readonly text: string;
  readonly answers: Readonly<Record<string, string>>;
  readonly correct: readonly string[];
}

export interface BuiltinQuestion {
  readonly id: string;
  readonly categoria: string;
  readonly imageIndex: number;
  readonly languages: Readonly<Partial<Record<Language, BuiltinLanguage>>>;
}

interface MutableBuiltin {
  readonly id: string;
  readonly categoria: string;
  readonly imageIndex: number;
  readonly languages: Partial<Record<Language, BuiltinLanguage>>;
}

const imageCache = new Map<string, Promise<Blob | undefined>>();

export interface BuiltinAsset {
  readonly categoria: string;
  readonly index: number;
}

export const builtinAssetOf = (
  question: { readonly i?: number | undefined },
  categoria: string
): BuiltinAsset | undefined => {
  const index = question.i ?? 0;
  return index > 0 ? { categoria, index } : undefined;
};

export const builtinAssetPath = ({ categoria, index }: BuiltinAsset): string =>
  `/img/${categoria}/${index}.jpg`;

export const loadBuiltinImage = async (
  categoria: string,
  imageIndex: number
): Promise<Blob | undefined> => {
  if (imageIndex <= 0 || typeof fetch !== "function") {
    return undefined;
  }
  const path = builtinAssetPath({ categoria, index: imageIndex });
  const cached = imageCache.get(path);
  if (cached !== undefined) {
    return await cached;
  }
  const task = (async (): Promise<Blob | undefined> => {
    try {
      const response = await fetch(path);
      return response.ok ? await response.blob() : undefined;
    } catch {
      return undefined;
    }
  })();
  imageCache.set(path, task);
  task.catch(() => {
    imageCache.delete(path);
  });
  return await task;
};

let cached: Promise<readonly BuiltinQuestion[]> | undefined;

const validCorrect = (
  value: string,
  answers: Readonly<Record<string, string>>
): readonly string[] | undefined => {
  const keys = correctKeys(value);
  return keys.length > 0 && keys.every((key) => Object.hasOwn(answers, key))
    ? keys
    : undefined;
};

const build = async (): Promise<readonly BuiltinQuestion[]> => {
  const corpora = await Promise.all(
    LANGUAGES.map(async (language) => ({
      language,
      corpus: await loadCorpus(language),
    }))
  );
  const byId = new Map<string, MutableBuiltin>();
  for (const { language, corpus } of corpora) {
    for (const [categoria, questions] of Object.entries(corpus.catego)) {
      for (const question of questions) {
        let entry = byId.get(question.id);
        if (entry === undefined) {
          entry = {
            id: question.id,
            categoria,
            imageIndex: question.i ?? 0,
            languages: {},
          };
          byId.set(question.id, entry);
        }
        const answers = Object.fromEntries(
          Object.entries(question.ans).map(([key, answer]) => [
            key,
            contentText(answer, language),
          ])
        );
        const correct = validCorrect(question.v, answers);
        entry.languages[language] = {
          text: contentText(question.q, language),
          answers,
          correct: correct ?? [],
        };
      }
    }
  }
  for (const entry of byId.values()) {
    const fallback =
      entry.languages.ro?.correct ??
      LANGUAGES.map((language) => entry.languages[language]?.correct).find(
        (correct) => correct !== undefined && correct.length > 0
      );
    if (fallback === undefined || fallback.length === 0) {
      continue;
    }
    for (const language of LANGUAGES) {
      const value = entry.languages[language];
      if (value !== undefined && value.correct.length === 0) {
        entry.languages[language] = { ...value, correct: fallback };
      }
    }
  }
  return [...byId.values()];
};

export const loadBuiltinQuestions = async (): Promise<
  readonly BuiltinQuestion[]
> => {
  cached ??= build();
  cached.catch(() => {
    cached = undefined;
  });
  return await cached;
};

export const loadBuiltinQuestionMap = async (): Promise<
  ReadonlyMap<string, BuiltinQuestion>
> => {
  const questions = await loadBuiltinQuestions();
  return new Map(questions.map((question) => [question.id, question] as const));
};
