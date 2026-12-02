import type { MediaId } from "./db/types";

export type QuizContent = string | LocalizedContent;

export interface LocalizedContent {
  text: Partial<Record<LangKeys, string>>;
  image?: Blob;
  imageId?: MediaId;
}

export type Ans = Record<string, QuizContent>;

export interface Category {
  id: string;
  q: QuizContent;
  ans: Ans;
  v: string;
  i?: number;
}

export type LangKeys = "ro" | "en" | "de" | "hu";
export type Catego = Record<string, Category[]>;
