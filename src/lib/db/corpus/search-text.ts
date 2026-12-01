const COMBINING_MARKS = /\p{M}+/gu;

const WHITESPACE = /\s+/g;

const LATIN_FOLDS: Record<string, string> = {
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
};

const LATIN_FOLD_PATTERN = /[ßæœøđðþłħıŋ]/g;

export const normalizeSearchText = (value: string): string =>
  value
    .normalize("NFD")
    .replaceAll(COMBINING_MARKS, "")
    .toLowerCase()
    .replaceAll(LATIN_FOLD_PATTERN, (letter) => LATIN_FOLDS[letter] ?? letter)
    .replaceAll(WHITESPACE, " ")
    .trim();
