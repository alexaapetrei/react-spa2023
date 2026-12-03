import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import type { CategoryLabels } from "../categories.ts";
import { isBuiltInCategory } from "./categories.ts";
import { primaryLanguageOfDraft } from "./custom-question-codec.ts";
import { isLanguage, isRecord } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  JsonRecord,
  Language,
} from "./types.ts";

export const QUESTION_SET_FORMAT = "first-principles-question-set";
export const QUESTION_SET_VERSION = 2;
export const QUESTION_SET_VERSIONS = [1, 2] as const;
export const QUESTION_SET_SUPPORTED_VERSIONS = QUESTION_SET_VERSIONS;
export const QUESTION_SET_MAX_BYTES = 100 * 1024 * 1024;

const SET_FILE = "set.json";
const IMAGE_DIRECTORY = "images/";
const ANSWER_KEY = /^[a-t]$/u;

const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/avif": "avif",
} as const;

const EXTENSION_MIMES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
} as const;

type ImageMime = keyof typeof MIME_EXTENSIONS;
type ImageExtension = keyof typeof EXTENSION_MIMES;

type QuestionSetVersion = (typeof QUESTION_SET_VERSIONS)[number];

const isQuestionSetVersion = (value: unknown): value is QuestionSetVersion =>
  typeof value === "number" &&
  (QUESTION_SET_VERSIONS as readonly number[]).includes(value);

const isImageMime = (value: string): value is ImageMime =>
  Object.hasOwn(MIME_EXTENSIONS, value);

const isImageExtension = (value: string): value is ImageExtension =>
  Object.hasOwn(EXTENSION_MIMES, value);

interface ExportedContent {
  text: Partial<Record<Language, string>>;
  image?: string;
}

interface ExportedQuestion {
  categoryId: string;
  primaryLang: Language;
  v: string;
  q: ExportedContent;
  ans: Record<string, ExportedContent>;
}

export interface QuestionSetCategory {
  readonly id: string;
  readonly labels: CategoryLabels;
}

interface PlannedImage {
  filename: string;
  blob: Blob;
}

export interface ParsedQuestionSet {
  readonly version: QuestionSetVersion;
  readonly categories: readonly QuestionSetCategory[];
  readonly drafts: CustomQuestionDraft[];
}

interface ExportableCategory {
  readonly id: string;
  readonly labels: CategoryLabels;
  readonly builtIn: boolean;
}

const extensionFor = (blob: Blob): string => {
  const mime = (blob.type || "image/jpeg").split(";")[0].trim().toLowerCase();
  const extension = isImageMime(mime) ? MIME_EXTENSIONS[mime] : undefined;
  if (extension === undefined) {
    throw new Error(`Unsupported image format: ${blob.type || "unknown"}`);
  }
  return extension;
};

const exportedText = (
  text: Partial<Record<Language, string>>
): Partial<Record<Language, string>> => {
  const exported: Partial<Record<Language, string>> = {};
  for (const language of ["ro", "en", "de", "hu"] as const) {
    const value = text[language];
    if (typeof value === "string" && value.trim().length > 0) {
      exported[language] = value;
    }
  }
  return exported;
};

const exportedLabels = (labels: CategoryLabels): CategoryLabels => {
  const exported: CategoryLabels = {};
  for (const language of ["ro", "en", "de", "hu"] as const) {
    const value = labels[language];
    if (typeof value === "string" && value.trim().length > 0) {
      exported[language] = value;
    }
  }
  return exported;
};

const planContent = (
  content: CustomQuestionContent,
  slot: string,
  images: PlannedImage[]
): ExportedContent => {
  const exported: ExportedContent = { text: exportedText(content.text) };
  if (content.image) {
    const filename = `${IMAGE_DIRECTORY}${slot}.${extensionFor(content.image)}`;
    images.push({ filename, blob: content.image });
    exported.image = filename;
  }
  return exported;
};

const parseImage = (
  path: unknown,
  files: Record<string, Uint8Array>
): Blob | undefined => {
  if (path === undefined) {
    return undefined;
  }
  if (
    typeof path !== "string" ||
    !path.startsWith(IMAGE_DIRECTORY) ||
    path.includes("..") ||
    path.includes("\\")
  ) {
    throw new Error("Invalid image path");
  }
  const bytes = files[path];
  if (bytes === undefined) {
    throw new Error("Missing image file");
  }
  const extension = path.split(".").pop()?.toLowerCase();
  const mime =
    extension !== undefined && isImageExtension(extension)
      ? EXTENSION_MIMES[extension]
      : undefined;
  if (mime === undefined) {
    throw new Error("Unsupported image format");
  }
  return new Blob([new Uint8Array(bytes)], { type: mime });
};

const parseContent = (
  value: unknown,
  files: Record<string, Uint8Array>
): CustomQuestionContent => {
  if (!isRecord(value) || !isRecord(value.text)) {
    throw new Error("Invalid content");
  }
  const text: Partial<Record<Language, string>> = {};
  for (const [language, translation] of Object.entries(value.text)) {
    if (!isLanguage(language) || typeof translation !== "string") {
      throw new Error("Invalid translation");
    }
    text[language] = translation;
  }
  const image = parseImage(value.image, files);
  if (
    image === undefined &&
    !Object.values(text).some((translation) => translation.trim())
  ) {
    throw new Error("Empty content");
  }
  return image === undefined ? { text } : { text, image };
};

const correctKeys = (value: string): string[] =>
  value.replaceAll(",", "").split("").filter(Boolean);

const planQuestion = (
  draft: CustomQuestionDraft,
  index: number,
  images: PlannedImage[]
): ExportedQuestion => {
  const number = index + 1;
  const q = planContent(draft.q, `${number}-q`, images);
  const ans = Object.fromEntries(
    Object.entries(draft.ans).map(([key, content]) => [
      key,
      planContent(content, `${number}-ans-${key}`, images),
    ])
  );
  return {
    categoryId: draft.categoria,
    primaryLang: primaryLanguageOfDraft(draft),
    v: draft.correct.join(""),
    q,
    ans,
  };
};

export const buildQuestionSetZip = async (
  drafts: readonly CustomQuestionDraft[],
  categories: readonly ExportableCategory[] = []
): Promise<Blob> => {
  const planned: PlannedImage[] = [];
  const questions = drafts.map((draft, index) =>
    planQuestion(draft, index, planned)
  );
  const exportedCategories = categories.flatMap((category) =>
    category.builtIn
      ? []
      : [{ id: category.id, labels: exportedLabels(category.labels) }]
  );
  const buffers = await Promise.all(
    planned.map(({ blob }) => blob.arrayBuffer())
  );
  const images = Object.fromEntries(
    planned.map(({ filename }, index) => [
      filename,
      new Uint8Array(buffers[index]),
    ])
  );
  const document = {
    format: QUESTION_SET_FORMAT,
    version: QUESTION_SET_VERSION,
    categories: exportedCategories,
    questions,
  };
  const archive = zipSync({
    [SET_FILE]: strToU8(JSON.stringify(document, null, 2)),
    ...images,
  });
  return new Blob([archive], { type: "application/zip" });
};

const parseCategory = (value: unknown): QuestionSetCategory => {
  if (!isRecord(value) || typeof value.id !== "string") {
    throw new TypeError("Invalid category");
  }
  const id = value.id.trim().toLowerCase();
  if (id.length === 0) {
    throw new Error("Invalid category");
  }
  if (!isRecord(value.labels)) {
    throw new Error("Invalid category labels");
  }
  const labels: CategoryLabels = {};
  for (const [language, label] of Object.entries(value.labels)) {
    if (!isLanguage(language) || typeof label !== "string") {
      throw new Error("Invalid category label");
    }
    const trimmed = label.trim();
    if (trimmed.length > 0) {
      labels[language] = trimmed;
    }
  }
  if (Object.keys(labels).length === 0) {
    throw new Error("Empty category labels");
  }
  return { id, labels };
};

const parseCategoryList = (value: unknown): QuestionSetCategory[] => {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new TypeError("Invalid categories");
  }
  const categories = value.map(parseCategory);
  const ids = new Set<string>();
  for (const category of categories) {
    if (ids.has(category.id)) {
      throw new Error(
        `The category "${category.id}" is defined more than once.`
      );
    }
    ids.add(category.id);
  }
  return categories;
};

interface ParseQuestionOptions {
  readonly version: QuestionSetVersion;
  readonly categoryIds: ReadonlySet<string>;
  readonly files: Record<string, Uint8Array>;
}

const questionCategory = (
  value: JsonRecord,
  version: QuestionSetVersion,
  categoryIds: ReadonlySet<string>
): string => {
  const rawCategory = version === 1 ? value.categoria : value.categoryId;
  if (typeof rawCategory !== "string" || rawCategory.trim().length === 0) {
    throw new TypeError("Invalid category");
  }
  const categoria =
    version === 1 ? rawCategory.trim() : rawCategory.trim().toLowerCase();
  if (
    version === 2 &&
    !isBuiltInCategory(categoria) &&
    !categoryIds.has(categoria)
  ) {
    throw new Error(`The category "${categoria}" is not defined in this set.`);
  }
  return categoria;
};

const parseAnswers = (
  rawAnswers: JsonRecord,
  files: Record<string, Uint8Array>
) => {
  const ans: Record<string, CustomQuestionContent> = {};
  for (const [key, content] of Object.entries(rawAnswers)) {
    if (!ANSWER_KEY.test(key)) {
      throw new Error("Invalid answer key");
    }
    ans[key] = parseContent(content, files);
  }
  return ans;
};

const parseQuestion = (
  value: unknown,
  { version, categoryIds, files }: ParseQuestionOptions
): CustomQuestionDraft => {
  if (!isRecord(value)) {
    throw new TypeError("Invalid question");
  }
  const categoria = questionCategory(value, version, categoryIds);
  if (typeof value.v !== "string") {
    throw new TypeError("Invalid answers");
  }
  const rawAnswers = value.ans;
  if (!isRecord(rawAnswers)) {
    throw new Error("Invalid answers");
  }
  const correct = correctKeys(value.v);
  if (
    correct.length === 0 ||
    new Set(correct).size !== correct.length ||
    correct.some((key) => !Object.hasOwn(rawAnswers, key))
  ) {
    throw new Error("Invalid correct answers");
  }
  const ans = parseAnswers(rawAnswers, files);
  const draft: CustomQuestionDraft = {
    categoria,
    correct,
    q: parseContent(value.q, files),
    ans,
  };
  if (version === 2 && value.primaryLang !== undefined) {
    if (!isLanguage(value.primaryLang)) {
      throw new Error("Invalid primary language");
    }
    draft.primaryLang = value.primaryLang;
  }
  if (version === 1 || draft.primaryLang === undefined) {
    draft.primaryLang = primaryLanguageOfDraft(draft);
  }
  return draft;
};

export const parseQuestionSetZip = (bytes: Uint8Array): ParsedQuestionSet => {
  if (bytes.length > QUESTION_SET_MAX_BYTES) {
    throw new Error("Question set is too large");
  }
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error("Invalid question set archive");
  }
  const setFile = files[SET_FILE];
  if (setFile === undefined) {
    throw new Error("Missing set.json");
  }
  let document: unknown;
  try {
    document = JSON.parse(strFromU8(setFile));
  } catch {
    throw new Error("Invalid question set document");
  }
  if (
    !isRecord(document) ||
    document.format !== QUESTION_SET_FORMAT ||
    !isQuestionSetVersion(document.version)
  ) {
    throw new Error("Unsupported question set");
  }
  const { version } = document;
  if (!Array.isArray(document.questions) || document.questions.length === 0) {
    throw new Error("Question set has no questions");
  }
  const categories = parseCategoryList(document.categories);
  const categoryIds = new Set(categories.map((category) => category.id));
  const drafts = document.questions.map((value) =>
    parseQuestion(value, { version, categoryIds, files })
  );
  return { version, categories, drafts };
};
