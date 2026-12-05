import type { Language, MediaId } from "./types.ts";

export type LanguageMap<T> = Partial<Record<Language, T>>;

export interface Content<Media> {
  readonly text: LanguageMap<string>;
  readonly image?: Media | undefined;
}

export interface Question<Media> {
  readonly id: string;
  readonly categoria: string;
  readonly primaryLanguage?: Language | undefined;
  readonly q: Content<Media>;
  readonly ans: Readonly<Record<string, Content<Media>>>;
  readonly correct: readonly string[];
  readonly createdAt?: number | undefined;
  readonly updatedAt?: number | undefined;
}

export type QuestionDoc = Question<MediaId>;
