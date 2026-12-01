export const LANGUAGES = ["ro", "en", "de", "hu"] as const;

export type Language = (typeof LANGUAGES)[number];

export const isLanguage = (value: unknown): value is Language =>
  typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);

export type Verdict = "correct" | "wrong";

export interface QuestionContent {
  q: string;
  ans: Record<string, string>;
}

declare const mediaIdBrand: unique symbol;

export type MediaId = string & { readonly [mediaIdBrand]: true };

export interface MediaRecord {
  id: MediaId;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  createdAt: number;
}

export interface MediaQuota {
  usage: number;
  quota: number;
}

export interface MediaStore {
  put(blob: Blob): Promise<MediaId>;
  get(id: MediaId): Promise<Blob | undefined>;
  getRecord(id: MediaId): Promise<MediaRecord | undefined>;
  has(id: MediaId): Promise<boolean>;
  delete(id: MediaId): Promise<void>;
  sweep(referenced: Iterable<MediaId>): Promise<number>;
  quota(): Promise<MediaQuota | null>;
  persist(): Promise<boolean>;
}

export type SearchSource = "corpus" | "custom";

export interface SearchResult {
  id: string;
  categoria: string;
  text: string;
  lang: Language;
  source: SearchSource;
  position: number;
}

export interface CustomQuestionContent {
  text: Partial<Record<Language, string>>;
  image?: Blob;
}

export interface CustomQuestionDraft {
  categoria: string;
  correct: string[];
  q: CustomQuestionContent;
  ans: Record<string, CustomQuestionContent>;
  id?: string;
  createdAt?: number;
}
