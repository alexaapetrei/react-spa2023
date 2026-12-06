import { describe, expect, it } from "vite-plus/test";

import { lastCategory, rememberCategory } from "./last-category.ts";
import { createUserStore } from "./store.ts";

describe(rememberCategory, () => {
  it("stores the normalized id", () => {
    const store = createUserStore();

    rememberCategory("  B ", store);

    expect(store.getValue("lastCategoria")).toBe("b");
  });

  it("ignores empty and non-string ids", () => {
    const store = createUserStore();
    rememberCategory("a", store);

    rememberCategory("   ", store);
    rememberCategory(undefined, store);
    rememberCategory(7, store);

    expect(store.getValue("lastCategoria")).toBe("a");
  });
});

describe(lastCategory, () => {
  it("reads what was remembered", () => {
    const store = createUserStore();

    rememberCategory("custom", store);

    expect(lastCategory(store)).toBe("custom");
  });

  it("reads empty before anything is remembered", () => {
    expect(lastCategory(createUserStore())).toBe("");
  });
});
