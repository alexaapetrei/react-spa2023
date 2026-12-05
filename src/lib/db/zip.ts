import { Result, Schema, SchemaIssue } from "effect";
import { strFromU8, strToU8, unzip, unzipSync, zip } from "fflate";

import type { CategoryLabels } from "../categories.ts";
import { builtInQuestionCategory } from "./builtin-questions.ts";
import { isBuiltInCategory } from "./categories.ts";
import {
  primaryLanguageOfDraft,
  validateDraft,
} from "./custom-question-codec.ts";
import { hashContentBytes } from "./media.ts";
import {
  QUESTION_SET_ISSUE_LIMIT,
  questionSetIssue,
  questionSetPath,
} from "./question-set-issues.ts";
import type {
  QuestionSetIssue,
  QuestionSetIssueCode,
} from "./question-set-issues.ts";
import { QuestionSetV3 } from "./question-set-schema.ts";
import type {
  QuestionSetV3Builtin,
  QuestionSetV3BuiltinLanguage,
  QuestionSetV3Edit,
  QuestionSetV3Question,
} from "./question-set-schema.ts";
import { isLanguage, isRecord } from "./types.ts";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  JsonRecord,
  Language,
} from "./types.ts";

export const QUESTION_SET_FORMAT = "first-principles-question-set";
export const QUESTION_SET_VERSION = 3;
export const QUESTION_SET_VERSIONS = [1, 2, 3] as const;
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
  category: string;
  primaryLanguage: Language;
  correct: readonly string[];
  question: ExportedContent;
  answers: Record<string, ExportedContent>;
}

interface ExportedEdit extends ExportedQuestion {
  id: string;
  updatedAt?: number;
}

interface ExportedBuiltinContent {
  text: string;
  image?: string;
}

interface ExportedBuiltinLanguage {
  correct: readonly string[];
  question: ExportedBuiltinContent;
  answers: Record<string, ExportedBuiltinContent>;
}

interface ExportedBuiltin {
  id: string;
  category: string;
  image?: string;
  languages: Partial<Record<Language, ExportedBuiltinLanguage>>;
}

export interface QuestionSetCategory {
  readonly id: string;
  readonly labels: CategoryLabels;
}

interface RegisteredImage {
  filename: string;
  bytes: Uint8Array;
}

interface CollectedImage {
  blob: Blob;
  extension: string;
}

interface ImageRegistry {
  reference: (blob: Blob) => string;
  settle: () => Promise<void>;
  entries: () => readonly RegisteredImage[];
}

const sameBytes = (left: Uint8Array, right: Uint8Array): boolean => {
  if (left.length !== right.length) {
    return false;
  }
  for (const [index, byte] of left.entries()) {
    if (byte !== right[index]) {
      return false;
    }
  }
  return true;
};

const createImageRegistry = (): ImageRegistry => {
  const collected: CollectedImage[] = [];
  const collectedBlobs = new Set<Blob>();
  const filenameByBlob = new WeakMap<Blob, string>();
  const registered: RegisteredImage[] = [];
  let settled = false;

  const reference = (blob: Blob): string => {
    if (!collectedBlobs.has(blob)) {
      collectedBlobs.add(blob);
      collected.push({ blob, extension: extensionFor(blob) });
    }
    return settled ? (filenameByBlob.get(blob) ?? "") : "";
  };

  const settle = async (): Promise<void> => {
    const identified = await Promise.all(
      collected.map(async ({ blob, extension }) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return { blob, bytes, extension, hash: await hashContentBytes(bytes) };
      })
    );
    const byHash = new Map<string, RegisteredImage[]>();
    for (const { blob, bytes, extension, hash } of identified) {
      const bucket = byHash.get(hash);
      const match = bucket?.find((image) => sameBytes(image.bytes, bytes));
      if (match !== undefined) {
        filenameByBlob.set(blob, match.filename);
        continue;
      }
      const image: RegisteredImage = {
        filename: `${IMAGE_DIRECTORY}${registered.length + 1}.${extension}`,
        bytes,
      };
      registered.push(image);
      if (bucket === undefined) {
        byHash.set(hash, [image]);
      } else {
        bucket.push(image);
      }
      filenameByBlob.set(blob, image.filename);
    }
    settled = true;
  };

  return { reference, settle, entries: () => registered };
};

export interface ParsedQuestionSet {
  readonly version: QuestionSetVersion;
  readonly categories: readonly QuestionSetCategory[];
  readonly drafts: CustomQuestionDraft[];
  readonly edits: readonly ParsedQuestionEdit[];
  readonly builtins: readonly ParsedBuiltin[];
}

export interface ParsedQuestionEdit {
  readonly id: string;
  readonly draft: CustomQuestionDraft;
  readonly updatedAt?: number | undefined;
}

export interface ParsedBuiltinLanguage {
  readonly correct: readonly string[];
  readonly q: CustomQuestionContent;
  readonly ans: Readonly<Record<string, CustomQuestionContent>>;
}

export interface ParsedBuiltin {
  readonly id: string;
  readonly categoria: string;
  readonly image?: Blob;
  readonly languages: Readonly<
    Partial<Record<Language, ParsedBuiltinLanguage>>
  >;
}

type MutableParsedBuiltin = {
  -readonly [Key in keyof ParsedBuiltin]: ParsedBuiltin[Key];
};

export interface ExportableBuiltinLanguage {
  readonly correct: readonly string[];
  readonly question: CustomQuestionContent;
  readonly answers: Readonly<Record<string, CustomQuestionContent>>;
}

export interface ExportableBuiltin {
  readonly id: string;
  readonly categoria: string;
  readonly image?: Blob;
  readonly languages: Readonly<
    Partial<Record<Language, ExportableBuiltinLanguage>>
  >;
}

interface ExportableCategory {
  readonly id: string;
  readonly labels: CategoryLabels;
  readonly builtIn: boolean;
}

export interface ExportableEdit {
  readonly id: string;
  readonly draft: CustomQuestionDraft;
  readonly updatedAt?: number | undefined;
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
  images: ImageRegistry
): ExportedContent => {
  const exported: ExportedContent = { text: exportedText(content.text) };
  if (content.image) {
    exported.image = images.reference(content.image);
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
  images: ImageRegistry
): ExportedQuestion => ({
  category: draft.categoria,
  primaryLanguage: primaryLanguageOfDraft(draft),
  correct: draft.correct,
  question: planContent(draft.q, images),
  answers: Object.fromEntries(
    Object.entries(draft.ans).map(([key, content]) => [
      key,
      planContent(content, images),
    ])
  ),
});

const planEdit = (
  edit: ExportableEdit,
  images: ImageRegistry
): ExportedEdit => {
  const exported = {
    id: edit.id,
    ...planQuestion(edit.draft, images),
  };
  return edit.updatedAt === undefined
    ? exported
    : { ...exported, updatedAt: edit.updatedAt };
};

const planBuiltin = (
  builtin: ExportableBuiltin,
  images: ImageRegistry
): ExportedBuiltin => {
  const image = planContent({ text: {}, image: builtin.image }, images);
  const languages: Partial<Record<Language, ExportedBuiltinLanguage>> = {};
  for (const [language, content] of Object.entries(builtin.languages) as [
    Language,
    ExportableBuiltinLanguage,
  ][]) {
    const question = planContent(content.question, images);
    const questionEntry: ExportedBuiltinLanguage["question"] = {
      text: question.text[language] ?? "",
    };
    if (question.image !== undefined) {
      questionEntry.image = question.image;
    }
    const answers: Record<string, ExportedBuiltinLanguage["answers"][string]> =
      {};
    for (const [key, answer] of Object.entries(content.answers)) {
      const planned = planContent(answer, images);
      const answerEntry: ExportedBuiltinLanguage["answers"][string] = {
        text: planned.text[language] ?? "",
      };
      if (planned.image !== undefined) {
        answerEntry.image = planned.image;
      }
      answers[key] = answerEntry;
    }
    languages[language] = {
      correct: content.correct,
      question: questionEntry,
      answers,
    };
  }
  const result: ExportedBuiltin = {
    id: builtin.id,
    category: builtin.categoria,
    languages,
  };
  if (image.image !== undefined) {
    result.image = image.image;
  }
  return result;
};

const zipArchive = (files: Parameters<typeof zip>[0]): Promise<Uint8Array> =>
  // oxlint-disable-next-line promise/avoid-new
  new Promise((resolve, reject) => {
    // oxlint-disable-next-line promise/prefer-await-to-callbacks
    zip(files, (error, data) => {
      if (error) {
        reject(error);
      } else {
        resolve(data);
      }
    });
  });

export const buildQuestionSetZip = async (
  drafts: readonly CustomQuestionDraft[],
  categories: readonly ExportableCategory[] = [],
  editList: readonly ExportableEdit[] = [],
  builtinList: readonly ExportableBuiltin[] = []
): Promise<Blob> => {
  if (
    drafts.length === 0 &&
    editList.length === 0 &&
    builtinList.length === 0
  ) {
    throw new Error("Question set has no questions or edits");
  }
  const images = createImageRegistry();
  for (const draft of drafts) {
    planQuestion(draft, images);
  }
  for (const edit of editList) {
    planEdit(edit, images);
  }
  for (const builtin of builtinList) {
    planBuiltin(builtin, images);
  }
  await images.settle();
  const questions = drafts.map((draft) => planQuestion(draft, images));
  const edits = editList.map((edit) => planEdit(edit, images));
  const builtins = builtinList.map((builtin) => planBuiltin(builtin, images));
  const exportedCategories = categories.map((category) => ({
    id: category.id,
    labels: exportedLabels(category.labels),
  }));
  const imageEntries = Object.fromEntries(
    images
      .entries()
      .map(
        ({ filename, bytes }) =>
          [filename, [bytes, { level: 6 }] as const] as const
      )
  );
  const document = {
    format: QUESTION_SET_FORMAT,
    version: QUESTION_SET_VERSION,
    categories: exportedCategories,
    questions,
    edits,
    builtins,
  };
  const archive = await zipArchive({
    [SET_FILE]: [
      strToU8(JSON.stringify(document, null, 2)),
      { level: 6 },
    ] as const,
    ...imageEntries,
  });
  return new Blob([new Uint8Array(archive)], { type: "application/zip" });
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

const issueForContentError = (
  error: unknown,
  path: string
): QuestionSetIssue => {
  const message = error instanceof Error ? error.message : "Invalid content";
  if (
    message === "Invalid image path" ||
    message === "Missing image file" ||
    message === "Unsupported image format"
  ) {
    return questionSetIssue("IMAGE_INVALID", path, message);
  }
  if (message === "Empty content") {
    return questionSetIssue("CONTENT_EMPTY", path, message);
  }
  return questionSetIssue("FIELD_INVALID", path, message);
};

const v3Labels = (labels: {
  readonly ro?: string | undefined;
  readonly en?: string | undefined;
  readonly de?: string | undefined;
  readonly hu?: string | undefined;
}): CategoryLabels => {
  const value: CategoryLabels = {};
  for (const language of ["ro", "en", "de", "hu"] as const) {
    const label = labels[language]?.trim();
    if (label !== undefined && label.length > 0) {
      value[language] = label;
    }
  }
  return value;
};

const v3Draft = (
  value: {
    readonly primaryLanguage: Language;
    readonly correct: readonly string[];
    readonly question: {
      readonly text: {
        readonly ro?: string | undefined;
        readonly en?: string | undefined;
        readonly de?: string | undefined;
        readonly hu?: string | undefined;
      };
      readonly image?: string | undefined;
    };
    readonly answers: Readonly<
      Record<
        string,
        {
          readonly text: {
            readonly ro?: string | undefined;
            readonly en?: string | undefined;
            readonly de?: string | undefined;
            readonly hu?: string | undefined;
          };
          readonly image?: string | undefined;
        }
      >
    >;
  },
  categoria: string,
  path: string,
  files: Record<string, Uint8Array>,
  issues: QuestionSetIssue[]
): CustomQuestionDraft | undefined => {
  const answerKeys = Object.keys(value.answers);
  if (answerKeys.length < 2 || answerKeys.length > 20) {
    issues.push(
      questionSetIssue(
        "FIELD_INVALID",
        `${path}.answers`,
        "A question needs between 2 and 20 answers.",
        { count: answerKeys.length }
      )
    );
  }
  const ans: Record<string, CustomQuestionContent> = {};
  for (const key of answerKeys) {
    if (!ANSWER_KEY.test(key)) {
      issues.push(
        questionSetIssue(
          "ANSWER_KEY_INVALID",
          `${path}.answers.${key}`,
          `The answer key "${key}" is not between a and t.`,
          { key }
        )
      );
      continue;
    }
    try {
      ans[key] = parseContent(value.answers[key], files);
    } catch (error) {
      issues.push(issueForContentError(error, `${path}.answers.${key}`));
    }
  }
  let q: CustomQuestionContent;
  try {
    q = parseContent(value.question, files);
  } catch (error) {
    issues.push(issueForContentError(error, `${path}.question`));
    return undefined;
  }
  const correct = [...value.correct];
  if (correct.length === 0) {
    issues.push(
      questionSetIssue(
        "CORRECT_ANSWER_INVALID",
        `${path}.correct`,
        "A question needs at least one correct answer."
      )
    );
  }
  if (new Set(correct).size !== correct.length) {
    issues.push(
      questionSetIssue(
        "CORRECT_ANSWER_INVALID",
        `${path}.correct`,
        "A correct answer is listed more than once."
      )
    );
  }
  for (const [index, key] of correct.entries()) {
    if (!Object.hasOwn(value.answers, key)) {
      issues.push(
        questionSetIssue(
          "CORRECT_ANSWER_INVALID",
          `${path}.correct[${index}]`,
          `The correct answer "${key}" is not one of the answers.`,
          { key }
        )
      );
    }
  }
  const draft: CustomQuestionDraft = {
    categoria,
    primaryLang: value.primaryLanguage,
    correct,
    q,
    ans,
  };
  try {
    validateDraft(draft);
  } catch (error) {
    issues.push(
      questionSetIssue(
        "FIELD_INVALID",
        path,
        error instanceof Error ? error.message : "Invalid question"
      )
    );
    return undefined;
  }
  return draft;
};

type QuestionSetV3Category = NonNullable<QuestionSetV3["categories"]>[number];

const parseV3Categories = (
  values: readonly QuestionSetV3Category[],
  issues: QuestionSetIssue[]
): QuestionSetCategory[] => {
  const categories: QuestionSetCategory[] = [];
  const defined = new Set<string>();
  for (const [index, category] of values.entries()) {
    const id = category.id.trim().toLowerCase();
    const path = `categories[${index}]`;
    if (id.length === 0) {
      issues.push(
        questionSetIssue(
          "FIELD_INVALID",
          `${path}.id`,
          "A category needs an id."
        )
      );
      continue;
    }
    if (defined.has(id)) {
      issues.push(
        questionSetIssue(
          "CATEGORY_DUPLICATE",
          `${path}.id`,
          `The category "${id}" is defined more than once.`,
          { id }
        )
      );
      continue;
    }
    const labels = v3Labels(category.labels);
    if (Object.keys(labels).length === 0) {
      issues.push(
        questionSetIssue(
          "CATEGORY_LABELS_EMPTY",
          `${path}.labels`,
          "A category needs at least one label."
        )
      );
      continue;
    }
    defined.add(id);
    categories.push({ id, labels });
  }
  return categories;
};

const parseV3Questions = (
  values: readonly QuestionSetV3Question[],
  defined: ReadonlySet<string>,
  files: Record<string, Uint8Array>,
  issues: QuestionSetIssue[]
): CustomQuestionDraft[] => {
  const drafts: CustomQuestionDraft[] = [];
  for (const [index, question] of values.entries()) {
    const path = `questions[${index}]`;
    const categoria = question.category.trim().toLowerCase();
    if (categoria.length === 0) {
      issues.push(
        questionSetIssue(
          "FIELD_INVALID",
          `${path}.category`,
          "A question needs a category."
        )
      );
      continue;
    }
    if (!isBuiltInCategory(categoria) && !defined.has(categoria)) {
      issues.push(
        questionSetIssue(
          "CATEGORY_UNKNOWN",
          `${path}.category`,
          `The category "${categoria}" is not defined in this set.`,
          { id: categoria }
        )
      );
      continue;
    }
    const draft = v3Draft(question, categoria, path, files, issues);
    if (draft !== undefined) {
      drafts.push(draft);
    }
  }
  return drafts;
};

const parseV3Edits = (
  values: readonly QuestionSetV3Edit[],
  files: Record<string, Uint8Array>,
  issues: QuestionSetIssue[]
): ParsedQuestionEdit[] => {
  const edits: ParsedQuestionEdit[] = [];
  const editIds = new Set<string>();
  for (const [index, edit] of values.entries()) {
    const path = `edits[${index}]`;
    const id = edit.id.trim();
    if (id.length === 0) {
      issues.push(
        questionSetIssue(
          "EDIT_ID_INVALID",
          `${path}.id`,
          "An edit needs a built-in question id."
        )
      );
      continue;
    }
    if (editIds.has(id)) {
      issues.push(
        questionSetIssue(
          "EDIT_ID_DUPLICATE",
          `${path}.id`,
          `The edit "${id}" is defined more than once.`,
          { id }
        )
      );
      continue;
    }
    const categoria = edit.category.trim().toLowerCase();
    if (!isBuiltInCategory(categoria)) {
      issues.push(
        questionSetIssue(
          "EDIT_CATEGORY_INVALID",
          `${path}.category`,
          "An edit must target a built-in category.",
          { id: categoria }
        )
      );
      continue;
    }
    const expected = builtInQuestionCategory(id);
    if (expected === undefined) {
      issues.push(
        questionSetIssue(
          "EDIT_ID_INVALID",
          `${path}.id`,
          `The built-in question "${id}" does not exist.`,
          { id }
        )
      );
      continue;
    }
    if (expected !== categoria) {
      issues.push(
        questionSetIssue(
          "EDIT_CATEGORY_MISMATCH",
          `${path}.category`,
          `The question "${id}" does not belong to the category "${categoria}".`,
          { id, category: categoria }
        )
      );
      continue;
    }
    const draft = v3Draft(edit, categoria, path, files, issues);
    if (draft === undefined) {
      continue;
    }
    editIds.add(id);
    const base = { id, draft: { ...draft, id } };
    edits.push(
      edit.updatedAt === undefined
        ? base
        : { ...base, updatedAt: edit.updatedAt }
    );
  }
  return edits;
};

const schemaIssueCode = (message: string): QuestionSetIssueCode => {
  if (message === "UnexpectedKey") {
    return "FIELD_UNKNOWN";
  }
  if (message === "MissingKey") {
    return "FIELD_REQUIRED";
  }
  return "FIELD_INVALID";
};

interface RawBuiltinContent {
  text: Partial<Record<Language, string>>;
  image?: string;
}

const parseBuiltinContent = (
  value: { readonly text: string; readonly image?: string | undefined },
  language: Language,
  path: string,
  files: Record<string, Uint8Array>,
  issues: QuestionSetIssue[]
): CustomQuestionContent | undefined => {
  try {
    const content: RawBuiltinContent = {
      text: { [language]: value.text },
    };
    if (value.image !== undefined) {
      content.image = value.image;
    }
    return parseContent(content, files);
  } catch (error) {
    issues.push(issueForContentError(error, path));
    return undefined;
  }
};

const parseBuiltinLanguage = (
  value: QuestionSetV3BuiltinLanguage,
  language: Language,
  path: string,
  files: Record<string, Uint8Array>,
  issues: QuestionSetIssue[]
): ParsedBuiltinLanguage | undefined => {
  const answerKeys = Object.keys(value.answers);
  if (answerKeys.length < 2 || answerKeys.length > 20) {
    issues.push(
      questionSetIssue(
        "FIELD_INVALID",
        `${path}.answers`,
        "A question needs between 2 and 20 answers.",
        { count: answerKeys.length }
      )
    );
  }
  const ans: Record<string, CustomQuestionContent> = {};
  for (const key of answerKeys) {
    if (!ANSWER_KEY.test(key)) {
      issues.push(
        questionSetIssue(
          "ANSWER_KEY_INVALID",
          `${path}.answers.${key}`,
          `The answer key "${key}" is not between a and t.`,
          { key }
        )
      );
      continue;
    }
    const content = parseBuiltinContent(
      value.answers[key],
      language,
      `${path}.answers.${key}`,
      files,
      issues
    );
    if (content !== undefined) {
      ans[key] = content;
    }
  }
  const q = parseBuiltinContent(
    value.question,
    language,
    `${path}.question`,
    files,
    issues
  );
  if (q === undefined) {
    return undefined;
  }
  const correct = [...value.correct];
  if (correct.length === 0) {
    issues.push(
      questionSetIssue(
        "CORRECT_ANSWER_INVALID",
        `${path}.correct`,
        "A question needs at least one correct answer."
      )
    );
  }
  if (new Set(correct).size !== correct.length) {
    issues.push(
      questionSetIssue(
        "CORRECT_ANSWER_INVALID",
        `${path}.correct`,
        "A correct answer is listed more than once."
      )
    );
  }
  for (const [index, key] of correct.entries()) {
    if (!Object.hasOwn(value.answers, key)) {
      issues.push(
        questionSetIssue(
          "CORRECT_ANSWER_INVALID",
          `${path}.correct[${index}]`,
          `The correct answer "${key}" is not one of the answers.`,
          { key }
        )
      );
    }
  }
  return { correct, q, ans };
};

const parseBuiltins = (
  values: readonly QuestionSetV3Builtin[],
  files: Record<string, Uint8Array>,
  issues: QuestionSetIssue[]
): ParsedBuiltin[] => {
  const builtins: ParsedBuiltin[] = [];
  const ids = new Set<string>();
  for (const [index, value] of values.entries()) {
    const path = `builtins[${index}]`;
    const id = value.id.trim();
    const categoria = value.category.trim().toLowerCase();
    if (id.length === 0) {
      issues.push(
        questionSetIssue(
          "EDIT_ID_INVALID",
          `${path}.id`,
          "A built-in question needs an id."
        )
      );
      continue;
    }
    if (ids.has(id)) {
      issues.push(
        questionSetIssue(
          "EDIT_ID_DUPLICATE",
          `${path}.id`,
          `The built-in question "${id}" is defined more than once.`,
          { id }
        )
      );
      continue;
    }
    const expected = builtInQuestionCategory(id);
    if (expected === undefined) {
      issues.push(
        questionSetIssue(
          "EDIT_ID_INVALID",
          `${path}.id`,
          `The built-in question "${id}" does not exist.`,
          { id }
        )
      );
      continue;
    }
    if (expected !== categoria) {
      issues.push(
        questionSetIssue(
          "EDIT_CATEGORY_MISMATCH",
          `${path}.category`,
          `The question "${id}" does not belong to the category "${categoria}".`,
          { id, category: categoria }
        )
      );
      continue;
    }
    const languages: Partial<Record<Language, ParsedBuiltinLanguage>> = {};
    let image: Blob | undefined;
    if (value.image !== undefined) {
      try {
        image = parseImage(value.image, files);
      } catch (error) {
        issues.push(issueForContentError(error, `${path}.image`));
        continue;
      }
    }
    for (const language of ["ro", "en", "de", "hu"] as const) {
      const languageValue = value.languages[language];
      if (languageValue === undefined) {
        continue;
      }
      const parsed = parseBuiltinLanguage(
        languageValue,
        language,
        `${path}.languages.${language}`,
        files,
        issues
      );
      if (parsed !== undefined) {
        languages[language] = parsed;
      }
    }
    if (Object.keys(languages).length === 0) {
      issues.push(
        questionSetIssue(
          "FIELD_INVALID",
          `${path}.languages`,
          "A built-in question needs at least one language."
        )
      );
      continue;
    }
    ids.add(id);
    const builtin: MutableParsedBuiltin = { id, categoria, languages };
    if (image !== undefined) {
      builtin.image = image;
    }
    builtins.push(builtin);
  }
  return builtins;
};

const parseV3 = (
  document: unknown,
  files: Record<string, Uint8Array>
): Result.Result<ParsedQuestionSet, readonly QuestionSetIssue[]> => {
  const decoded = Schema.decodeUnknownResult(QuestionSetV3)(document, {
    errors: "all",
    onExcessProperty: "error",
  });
  if (Result.isFailure(decoded)) {
    const formatted = SchemaIssue.makeFormatterStandardSchemaV1({
      leafHook: (issue) => issue._tag,
    })(decoded.failure.issue).issues;
    const issues = formatted
      .slice(0, QUESTION_SET_ISSUE_LIMIT)
      .map((entry) =>
        questionSetIssue(
          schemaIssueCode(entry.message),
          questionSetPath(entry.path),
          entry.message
        )
      );
    return Result.fail(
      issues.length === 0
        ? [
            questionSetIssue(
              "FIELD_INVALID",
              "$",
              "The question set is not valid."
            ),
          ]
        : issues
    );
  }

  const data = decoded.success;
  const issues: QuestionSetIssue[] = [];
  const categories = parseV3Categories(data.categories ?? [], issues);
  const defined = new Set(categories.map((category) => category.id));
  const drafts = parseV3Questions(data.questions ?? [], defined, files, issues);
  const edits = parseV3Edits(data.edits ?? [], files, issues);
  const builtins = parseBuiltins(data.builtins ?? [], files, issues);
  if (drafts.length === 0 && edits.length === 0 && builtins.length === 0) {
    issues.push(
      questionSetIssue(
        "SET_EMPTY",
        "$",
        "The question set contains no questions or edits."
      )
    );
  }
  return issues.length === 0
    ? Result.succeed({ version: 3, categories, drafts, edits, builtins })
    : Result.fail(issues.slice(0, QUESTION_SET_ISSUE_LIMIT));
};

const parseLegacyDocument = (
  document: JsonRecord,
  files: Record<string, Uint8Array>,
  version: 1 | 2
): ParsedQuestionSet => {
  if (!Array.isArray(document.questions) || document.questions.length === 0) {
    throw new Error("Question set has no questions");
  }
  const categories = parseCategoryList(document.categories);
  const categoryIds = new Set(categories.map((category) => category.id));
  const drafts = document.questions.map((value) =>
    parseQuestion(value, { version, categoryIds, files })
  );
  return { version, categories, drafts, edits: [], builtins: [] };
};

const unzipArchive = (bytes: Uint8Array): Promise<Record<string, Uint8Array>> =>
  // oxlint-disable-next-line promise/avoid-new
  new Promise((resolve, reject) => {
    // oxlint-disable-next-line promise/prefer-await-to-callbacks
    unzip(bytes, (error, files) => {
      if (error) {
        reject(error);
      } else {
        resolve(files);
      }
    });
  });

const parseQuestionSetFiles = (
  files: Record<string, Uint8Array>
): Result.Result<ParsedQuestionSet, readonly QuestionSetIssue[]> => {
  const setFile = files[SET_FILE];
  if (setFile === undefined) {
    return Result.fail([
      questionSetIssue("SET_FILE_MISSING", "set.json", "Missing set.json."),
    ]);
  }
  let document: unknown;
  try {
    document = JSON.parse(strFromU8(setFile));
  } catch {
    return Result.fail([
      questionSetIssue(
        "JSON_INVALID",
        "set.json",
        "Invalid question set document"
      ),
    ]);
  }
  if (!isRecord(document) || document.format !== QUESTION_SET_FORMAT) {
    return Result.fail([
      questionSetIssue("FORMAT_INVALID", "format", "Unsupported question set"),
    ]);
  }
  if (!isQuestionSetVersion(document.version)) {
    return Result.fail([
      questionSetIssue(
        "VERSION_UNSUPPORTED",
        "version",
        "Unsupported question set"
      ),
    ]);
  }
  const { version } = document;
  if (version === 3) {
    return parseV3(document, files);
  }
  try {
    return Result.succeed(parseLegacyDocument(document, files, version));
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Invalid question set";
    const code =
      message === "Question set has no questions"
        ? "SET_EMPTY"
        : "FIELD_INVALID";
    return Result.fail([questionSetIssue(code, "$", message)]);
  }
};

export const parseQuestionSetZipResult = (
  bytes: Uint8Array
): Result.Result<ParsedQuestionSet, readonly QuestionSetIssue[]> => {
  if (bytes.length > QUESTION_SET_MAX_BYTES) {
    return Result.fail([
      questionSetIssue("SET_TOO_LARGE", "$", "Question set is too large"),
    ]);
  }
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    return Result.fail([
      questionSetIssue("ARCHIVE_INVALID", "$", "Invalid question set archive"),
    ]);
  }
  return parseQuestionSetFiles(files);
};

export const parseQuestionSetZipResultAsync = async (
  bytes: Uint8Array
): Promise<Result.Result<ParsedQuestionSet, readonly QuestionSetIssue[]>> => {
  if (bytes.length > QUESTION_SET_MAX_BYTES) {
    return Result.fail([
      questionSetIssue("SET_TOO_LARGE", "$", "Question set is too large"),
    ]);
  }
  let files: Record<string, Uint8Array>;
  try {
    files = await unzipArchive(bytes);
  } catch {
    return Result.fail([
      questionSetIssue("ARCHIVE_INVALID", "$", "Invalid question set archive"),
    ]);
  }
  return parseQuestionSetFiles(files);
};

export const parseQuestionSetZip = (bytes: Uint8Array): ParsedQuestionSet => {
  const result = parseQuestionSetZipResult(bytes);
  if (Result.isFailure(result)) {
    throw new Error(result.failure[0]?.message ?? "Invalid question set");
  }
  return result.success;
};
