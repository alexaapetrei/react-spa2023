import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { isLanguage, isRecord } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
} from "./types.ts";

export const QUESTION_SET_FORMAT = "first-principles-question-set";
export const QUESTION_SET_VERSION = 1;
export const QUESTION_SET_MAX_BYTES = 100 * 1024 * 1024;

const SET_FILE = "set.json";
const IMAGE_DIRECTORY = "images/";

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

const isImageMime = (value: string): value is ImageMime =>
  Object.hasOwn(MIME_EXTENSIONS, value);

const isImageExtension = (value: string): value is ImageExtension =>
  Object.hasOwn(EXTENSION_MIMES, value);

interface ExportedContent {
  text: Partial<Record<Language, string>>;
  image?: string;
}

interface ExportedQuestion {
  categoria: string;
  v: string;
  q: ExportedContent;
  ans: Record<string, ExportedContent>;
}

interface PlannedImage {
  filename: string;
  blob: Blob;
}

export interface ParsedQuestionSet {
  drafts: CustomQuestionDraft[];
}

const extensionFor = (blob: Blob): string => {
  const mime = (blob.type || "image/jpeg").split(";")[0].trim().toLowerCase();
  const extension = isImageMime(mime) ? MIME_EXTENSIONS[mime] : undefined;
  if (extension === undefined) {
    throw new Error(`Unsupported image format: ${blob.type || "unknown"}`);
  }
  return extension;
};

const planContent = (
  content: CustomQuestionContent,
  slot: string,
  images: PlannedImage[]
): ExportedContent => {
  const exported: ExportedContent = { text: { ...content.text } };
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
    categoria: draft.categoria,
    v: draft.correct.join(""),
    q,
    ans,
  };
};

export const buildQuestionSetZip = async (
  drafts: readonly CustomQuestionDraft[]
): Promise<Blob> => {
  const planned: PlannedImage[] = [];
  const questions = drafts.map((draft, index) =>
    planQuestion(draft, index, planned)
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
    questions,
  };
  const archive = zipSync({
    [SET_FILE]: strToU8(JSON.stringify(document, null, 2)),
    ...images,
  });
  return new Blob([archive], { type: "application/zip" });
};

const parseQuestion = (
  value: unknown,
  files: Record<string, Uint8Array>
): CustomQuestionDraft => {
  if (!isRecord(value)) {
    throw new TypeError("Invalid question");
  }
  if (typeof value.categoria !== "string") {
    throw new TypeError("Invalid category");
  }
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
  const ans: Record<string, CustomQuestionContent> = {};
  for (const [key, content] of Object.entries(rawAnswers)) {
    ans[key] = parseContent(content, files);
  }
  return {
    categoria: value.categoria,
    correct,
    q: parseContent(value.q, files),
    ans,
  };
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
    document.version !== QUESTION_SET_VERSION
  ) {
    throw new Error("Unsupported question set");
  }
  if (!Array.isArray(document.questions) || document.questions.length === 0) {
    throw new Error("Question set has no questions");
  }
  const drafts = document.questions.map((value) => parseQuestion(value, files));
  return { drafts };
};
