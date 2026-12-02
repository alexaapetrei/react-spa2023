import { describe, expect, it } from "vite-plus/test";

import { normalizeSearchText } from "./search-text.ts";

describe(normalizeSearchText, () => {
  it("folds Romanian diacritics in lower and upper case", () => {
    expect(normalizeSearchText("Șoseaua Țării întâlnire")).toBe(
      "soseaua tarii intalnire"
    );
    expect(normalizeSearchText("ÎNTÂLNIRE ȘI ȚARĂ")).toBe("intalnire si tara");
    expect(normalizeSearchText("ĂÂÎȘȚ ăâîșț")).toBe("aaist aaist");
  });

  it("strips other common Latin marks and letters", () => {
    expect(normalizeSearchText("Élan Über naïve café")).toBe(
      "elan uber naive cafe"
    );
    expect(normalizeSearchText("São Paulo déjà-vu")).toBe("sao paulo deja-vu");
    expect(normalizeSearchText("Hauptstraße")).toBe("hauptstrasse");
  });

  it("collapses whitespace and trims", () => {
    expect(normalizeSearchText("  a\n\tb   c ")).toBe("a b c");
    expect(normalizeSearchText("")).toBe("");
  });

  it("is idempotent", () => {
    const folded = normalizeSearchText("Frâna de mână");
    expect(folded).toBe("frana de mana");
    expect(normalizeSearchText(folded)).toBe(folded);
  });
});
