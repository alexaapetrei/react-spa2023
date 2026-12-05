import { describe, expect, it } from "vite-plus/test";

import { builtinAssetOf, builtinAssetPath } from "./builtin-corpus.ts";

describe("built-in asset references", () => {
  it("treats a missing or zero image index as no asset", () => {
    expect(builtinAssetOf({}, "a")).toBeUndefined();
    expect(builtinAssetOf({ i: 0 }, "a")).toBeUndefined();
  });

  it("keeps the category and index for a built-in image", () => {
    expect(builtinAssetOf({ i: 3 }, "a")).toStrictEqual({
      categoria: "a",
      index: 3,
    });
    expect(builtinAssetPath({ categoria: "a", index: 3 })).toBe("/img/a/3.jpg");
  });
});
