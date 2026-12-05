import { Schema } from "effect";

import { MediaIdSchema, isLanguage } from "./types.ts";
import type { Language, MediaId } from "./types.ts";

const CONTENT_ROW_SEPARATOR = "|";

export const customContentRowId = (
  questionId: string,
  lang: Language
): string => `${questionId}${CONTENT_ROW_SEPARATOR}${lang}`;

export const splitCustomContentRowId = (
  rowId: string
): { questionId: string; lang: Language } | undefined => {
  const index = rowId.lastIndexOf(CONTENT_ROW_SEPARATOR);
  if (index <= 0 || index === rowId.length - 1) {
    return undefined;
  }
  const questionId = rowId.slice(0, index);
  const lang = rowId.slice(index + 1);
  return isLanguage(lang) ? { questionId, lang } : undefined;
};

export const mediaIdFromHash = (hex: string): MediaId => {
  const normalized = hex.trim().toLowerCase();
  if (normalized.length === 0) {
    throw new Error("A media id requires a content hash.");
  }
  return Schema.decodeUnknownSync(MediaIdSchema)(normalized);
};
