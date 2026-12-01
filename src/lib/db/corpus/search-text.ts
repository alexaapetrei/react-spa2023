const COMBINING_MARKS = /\p{M}+/gu;

const WHITESPACE = /\s+/gu;

const LATIN_FOLDS = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  đ: "d",
  ð: "d",
  þ: "th",
  ł: "l",
  ħ: "h",
  ı: "i",
  ŋ: "n",
} as const;

const LATIN_FOLD_PATTERN = /[ßæœøđðþłħıŋ]/gu;

type LatinFold = keyof typeof LATIN_FOLDS;

const isLatinFold = (value: string): value is LatinFold =>
  Object.hasOwn(LATIN_FOLDS, value);

const foldLatin = (letter: string): string =>
  isLatinFold(letter) ? LATIN_FOLDS[letter] : letter;

export const normalizeSearchText = (value: string): string =>
  value
    .normalize("NFD")
    .replaceAll(COMBINING_MARKS, "")
    .toLowerCase()
    .replaceAll(LATIN_FOLD_PATTERN, foldLatin)
    .replaceAll(WHITESPACE, " ")
    .trim();
