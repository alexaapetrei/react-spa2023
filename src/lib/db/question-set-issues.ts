import { Schema } from "effect";

export const QUESTION_SET_ISSUE_LIMIT = 20;

export const QUESTION_SET_ISSUE_CODES = [
  "ARCHIVE_INVALID",
  "SET_FILE_MISSING",
  "JSON_INVALID",
  "FORMAT_INVALID",
  "VERSION_UNSUPPORTED",
  "SET_EMPTY",
  "SET_TOO_LARGE",
  "FIELD_INVALID",
  "FIELD_REQUIRED",
  "FIELD_UNKNOWN",
  "CATEGORY_DUPLICATE",
  "CATEGORY_LABELS_EMPTY",
  "CATEGORY_UNKNOWN",
  "EDIT_ID_INVALID",
  "EDIT_ID_DUPLICATE",
  "EDIT_CATEGORY_INVALID",
  "EDIT_CATEGORY_MISMATCH",
  "ANSWER_KEY_INVALID",
  "CORRECT_ANSWER_INVALID",
  "CONTENT_EMPTY",
  "PRIMARY_LANGUAGE_INVALID",
  "IMAGE_INVALID",
  "IMPORT_FAILED",
  "EXPORT_FAILED",
] as const;

export type QuestionSetIssueCode = (typeof QUESTION_SET_ISSUE_CODES)[number];

export interface QuestionSetIssue {
  readonly code: QuestionSetIssueCode;
  readonly path: string;
  readonly message: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export const QuestionSetIssueSchema = Schema.Struct({
  code: Schema.Literals(QUESTION_SET_ISSUE_CODES),
  path: Schema.String,
  message: Schema.String,
  params: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Number]))
  ),
});

export const questionSetIssue = (
  code: QuestionSetIssueCode,
  path: string,
  message: string,
  params?: Readonly<Record<string, string | number>>
): QuestionSetIssue =>
  params === undefined
    ? { code, path, message }
    : { code, path, message, params };

export const questionSetPath = (
  path: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined
): string => {
  if (path === undefined || path.length === 0) {
    return "$";
  }
  let value = "";
  for (const raw of path) {
    const part =
      typeof raw === "object" && raw !== null && "key" in raw ? raw.key : raw;
    if (typeof part === "number") {
      value += `[${part}]`;
      continue;
    }
    const key = String(part);
    value += /^[A-Za-z_$][\w$]*$/u.test(key) ? `.${key}` : `["${key}"]`;
  }
  return value.startsWith(".") ? value.slice(1) : value;
};
