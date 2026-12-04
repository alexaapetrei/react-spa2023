import { describe, expect, it } from "vite-plus/test";

import categoDe from "@/data/catego-de.json";
import categoEn from "@/data/catego-en.json";
import categoHu from "@/data/catego-hu.json";
import categoRo from "@/data/catego.json";

import type { Language } from "../types.ts";
import { corpusLanguagesOf } from "./category-languages";

const datasets: readonly (readonly [Language, ReadonlySet<string>])[] = [
  ["ro", new Set(Object.keys(categoRo))],
  ["en", new Set(Object.keys(categoEn))],
  ["de", new Set(Object.keys(categoDe))],
  ["hu", new Set(Object.keys(categoHu))],
];

describe(corpusLanguagesOf, () => {
  it("matches the categories each dataset carries", () => {
    const categories = new Set(datasets.flatMap(([, present]) => [...present]));

    expect(categories.size).toBeGreaterThan(0);

    for (const categoria of categories) {
      const supported = datasets.flatMap(([language, present]) =>
        present.has(categoria) ? [language] : []
      );
      expect(corpusLanguagesOf(categoria)).toStrictEqual(supported);
    }
  });
});
