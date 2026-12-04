import { describe, expect, it } from "vite-plus/test";

import { isUlid, ulid } from "./ulid.ts";

describe(ulid, () => {
  it("returns 26 lowercase Crockford characters", () => {
    const value = ulid();
    expect(value).toHaveLength(26);
    expect(value).toMatch(/^[0-9a-hjkmnp-tv-z]{26}$/u);
    expect(value).toBe(value.toLowerCase());
    expect(isUlid(value)).toBeTruthy();
  });

  it("orders by timestamp prefix", () => {
    const early = ulid(1_700_000_000_000);
    const late = ulid(1_700_000_001_000);
    expect(early < late).toBeTruthy();
    expect(early.slice(0, 10)).not.toBe(late.slice(0, 10));
  });

  it("never repeats", () => {
    const values = new Set(
      Array.from({ length: 200 }, () => ulid(1_700_000_000_000))
    );
    expect(values.size).toBe(200);
  });

  it("rejects strings that are not ULIDs", () => {
    expect(isUlid("")).toBeFalsy();
    expect(isUlid("a-1")).toBeFalsy();
    expect(isUlid("01j8z6m8c9x4q2v7w3t5y6b1n")).toBeFalsy();
    expect(isUlid("01J8Z6M8C9X4Q2V7W3T5Y6B1N0")).toBeFalsy();
    expect(isUlid("01j8z6m8c9x4q2v7w3t5y6b1n0")).toBeTruthy();
  });
});
