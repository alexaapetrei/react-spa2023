import { Schema } from "effect";

export const LANGUAGES = ["ro", "en", "de", "hu"] as const;

export type Language = (typeof LANGUAGES)[number];

export const isLanguage = (value: unknown): value is Language =>
  typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);

export type Verdict = "correct" | "wrong";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonRecord = Record<string, JsonValue>;

export const isRecord = <T>(value: T): value is T & JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

interface PromiseResolvers<Value> {
  promise: Promise<Value>;
  resolve: (value: Value | PromiseLike<Value>) => void;
  reject: (reason?: unknown) => void;
}

declare global {
  interface PromiseConstructor {
    withResolvers: <Value>() => PromiseResolvers<Value>;
  }
}

export interface QuestionContent {
  q: string;
  ans: Record<string, string>;
}

export const MediaIdSchema = Schema.NonEmptyString.pipe(
  Schema.brand("MediaId")
);

export type MediaId = typeof MediaIdSchema.Type;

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
  put: (blob: Blob) => Promise<MediaId>;
  get: (id: MediaId) => Promise<Blob | undefined>;
  getRecord: (id: MediaId) => Promise<MediaRecord | undefined>;
  has: (id: MediaId) => Promise<boolean>;
  delete: (id: MediaId) => Promise<void>;
  sweep: (referenced: Iterable<MediaId>) => Promise<number>;
  quota: () => Promise<MediaQuota | null>;
  persist: () => Promise<boolean>;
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
  image?: Blob | undefined;
}

export interface CustomQuestionDraft {
  categoria: string;
  correct: string[];
  q: CustomQuestionContent;
  ans: Record<string, CustomQuestionContent>;
  primaryLang?: Language;
  id?: string;
  createdAt?: number;
}
