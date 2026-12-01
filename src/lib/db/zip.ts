import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { isLanguage } from "./types.ts";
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

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/avif": "avif",
};

const EXTENSION_MIMES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
};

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const extensionFor = (blob: Blob): string => {
  const mime = (blob.type || "image/jpeg").split(";")[0].trim().toLowerCase();
  const extension = MIME_EXTENSIONS[mime];
  if (extension === undefined) {
    throw new Error(`Unsupported image format: ${blob.type || "unknown"}`);
  }
  return extension;
};

const exportContent = async (
  content: CustomQuestionContent,
  slot: string,
  images: Record<string, Uint8Array>
): Promise<ExportedContent> => {
  const exported: ExportedContent = { text: { ...content.text } };
  if (content.image) {
    const filename = `${IMAGE_DIRECTORY}${slot}.${extensionFor(content.image)}`;
    images[filename] = new Uint8Array(await content.image.arrayBuffer());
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
  const mime = extension === undefined ? undefined : EXTENSION_MIMES[extension];
  if (mime === undefined) {
    throw new Error("Unsupported image format");
  }
  return new Blob([[...bytes]], { type: mime });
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

export const buildQuestionSetZip = async (
  drafts: readonly CustomQuestionDraft[]
): Promise<Blob> => {
  const images: Record<string, Uint8Array> = {};
  const questions: ExportedQuestion[] = [];
  for (const [index, draft] of drafts.entries()) {
    const number = index + 1;
    const q = await exportContent(draft.q, `${number}-q`, images);
    const ans: Record<string, ExportedContent> = {};
    for (const [key, content] of Object.entries(draft.ans)) {
      ans[key] = await exportContent(content, `${number}-ans-${key}`, images);
    }
    questions.push({
      categoria: draft.categoria,
      v: draft.correct.join(""),
      q,
      ans,
    });
  }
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

export const parseQuestionSetZip = (
  bytes: Uint8Array
): { drafts: CustomQuestionDraft[] } => {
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
  const drafts = document.questions.map((value): CustomQuestionDraft => {
    if (!isRecord(value)) {
      throw new Error("Invalid question");
    }
    if (typeof value.categoria !== "string") {
      throw new TypeError("Invalid category");
    }
    if (typeof value.v !== "string" || !isRecord(value.ans)) {
      throw new Error("Invalid answers");
    }
    const correct = correctKeys(value.v);
    if (
      correct.length === 0 ||
      new Set(correct).size !== correct.length ||
      correct.some((key) => !Object.hasOwn(value.ans, key))
    ) {
      throw new Error("Invalid correct answers");
    }
    const ans: Record<string, CustomQuestionContent> = {};
    for (const [key, content] of Object.entries(value.ans)) {
      ans[key] = parseContent(content, files);
    }
    return {
      categoria: value.categoria,
      correct,
      q: parseContent(value.q, files),
      ans,
    };
  });
  return { drafts };
};
