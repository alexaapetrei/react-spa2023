import type { MediaId } from "./db/types";

export type QuizContent = string | LocalizedContent;

export type LocalizedContent = {
  text: Partial<Record<LangKeys, string>>;
  image?: Blob;
  imageId?: MediaId;
};

export type Ans = {
  [key: string]: QuizContent;
};

export type Category = {
  id: string;
  q: QuizContent;
  ans: Ans;
  v: string;
  i?: number;
};

export type LangKeys = "ro" | "en" | "de" | "hu";
export type Catego = {
  [key: string]: Category[];
};
