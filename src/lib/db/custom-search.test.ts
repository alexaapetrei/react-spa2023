import { describe, expect, it } from "vite-plus/test";

import { searchCustom } from "./custom-search.ts";
import { addCustomQuestion } from "./custom-questions.ts";
import { createUserStore } from "./store.ts";
import type { CustomQuestionDraft } from "./types.ts";

const draft = (
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  categoria: "a",
  primaryLang: "ro",
  correct: ["a"],
  q: { text: { ro: "Care este viteza maximă în localitate?" } },
  ans: {
    a: { text: { ro: "50 km/h" } },
    b: { text: { ro: "60 km/h" } },
  },
  ...overrides,
});

describe(searchCustom, () => {
  it("finds a Romanian-primary question while searching in English", async () => {
    const store = createUserStore();
    await addCustomQuestion(draft(), store);

    const results = searchCustom("viteza", store, "en");
    expect(results).toHaveLength(1);
    expect(results[0]?.categoria).toBe("a");
    expect(results[0]?.text).toBe("Care este viteza maximă în localitate?");
  });

  it("prefers the active language when the translation also matches", async () => {
    const store = createUserStore();
    await addCustomQuestion(
      draft({
        q: {
          text: {
            ro: "Care este viteza maximă?",
            en: "What is the maximum speed?",
          },
        },
        ans: {
          a: { text: { ro: "50", en: "50" } },
          b: { text: { ro: "60", en: "60" } },
        },
      }),
      store
    );

    const english = searchCustom("speed", store, "en");
    expect(english).toHaveLength(1);
    expect(english[0]?.text).toBe("What is the maximum speed?");

    const romanian = searchCustom("viteza", store, "ro");
    expect(romanian).toHaveLength(1);
    expect(romanian[0]?.text).toBe("Care este viteza maximă?");
  });

  it("deduplicates a question that matches in several languages", async () => {
    const store = createUserStore();
    await addCustomQuestion(
      draft({
        q: { text: { ro: "Viteza", en: "Viteza" } },
        ans: {
          a: { text: { ro: "50", en: "50" } },
          b: { text: { ro: "60", en: "60" } },
        },
      }),
      store
    );

    expect(searchCustom("viteza", store, "en")).toHaveLength(1);
  });
});
