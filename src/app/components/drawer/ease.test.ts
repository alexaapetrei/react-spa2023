import { describe, expect, it } from "vite-plus/test";

import {
  EASE_SAMPLES,
  linearEasing,
  settleDurationMs,
  springCurve,
} from "./ease.ts";

const SLOW = 0.1;

const FAST = 1;

const OVERSHOOT = 0.02;

const VELOCITIES = [0, 0.1, 0.4, 1, 2];

const halfwayIndex = (curve: readonly number[]): number =>
  curve.findIndex((value) => value >= 0.5);

describe(springCurve, () => {
  it("samples every interval", () => {
    expect(springCurve(0)).toHaveLength(EASE_SAMPLES + 1);
  });

  it("starts at the origin and lands on the target", () => {
    for (const velocity of VELOCITIES) {
      const curve = springCurve(velocity);
      expect(curve[0]).toBe(0);
      expect(curve.at(-1)).toBe(1);
    }
  });

  it("never moves backwards", () => {
    for (const velocity of VELOCITIES) {
      const curve = springCurve(velocity);
      for (let index = 1; index < curve.length; index += 1) {
        expect(curve[index]).toBeGreaterThanOrEqual(curve[index - 1]);
      }
    }
  });

  it("overshoots the target by no more than 0.02", () => {
    for (const velocity of VELOCITIES) {
      const curve = springCurve(velocity);
      expect(Math.max(...curve)).toBeLessThanOrEqual(1 + OVERSHOOT);
      expect(Math.min(...curve)).toBeGreaterThanOrEqual(0);
    }
  });

  it("carries a faster release further along the curve", () => {
    const fast = springCurve(FAST);
    const slow = springCurve(SLOW);
    expect(fast[1]).toBeGreaterThan(slow[1]);
    expect(fast[3]).toBeGreaterThan(slow[3]);
    expect(halfwayIndex(fast)).toBeLessThan(halfwayIndex(slow));
  });

  it("treats a non-finite release as a standstill", () => {
    expect(springCurve(Number.NaN)).toStrictEqual(springCurve(0));
    expect(springCurve(Number.POSITIVE_INFINITY)).toStrictEqual(springCurve(0));
    expect(springCurve(Number.NEGATIVE_INFINITY)).toStrictEqual(springCurve(0));
  });
});

describe(settleDurationMs, () => {
  it("stays inside the settle window", () => {
    for (const velocity of [...VELOCITIES, 10, -10]) {
      const duration = settleDurationMs(velocity);
      expect(duration).toBeGreaterThanOrEqual(120);
      expect(duration).toBeLessThanOrEqual(420);
    }
  });

  it("shortens for a faster release", () => {
    expect(settleDurationMs(FAST)).toBeLessThan(settleDurationMs(SLOW));
    expect(settleDurationMs(0)).toBe(320);
    expect(settleDurationMs(FAST)).toBe(140);
  });

  it("never returns a non-finite value", () => {
    for (const velocity of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      const duration = settleDurationMs(velocity);
      expect(Number.isFinite(duration)).toBeTruthy();
      expect(duration).toBe(320);
    }
  });
});

describe(linearEasing, () => {
  it("wraps the curve in a linear() function", () => {
    const easing = linearEasing(0.4);
    expect(easing.startsWith("linear(")).toBeTruthy();
    expect(easing.endsWith(")")).toBeTruthy();
    expect(easing).toMatch(/^linear\(.*\)$/u);
  });

  it("ends on an exact target", () => {
    for (const velocity of VELOCITIES) {
      expect(linearEasing(velocity).endsWith("1)")).toBeTruthy();
    }
  });

  it("formats every stop with at most three decimals", () => {
    const points = linearEasing(0.4).slice("linear(".length, -1).split(", ");
    expect(points).toHaveLength(EASE_SAMPLES + 1);
    for (const point of points) {
      expect(point).toMatch(/^\d(?:\.\d{1,3})?$/u);
    }
  });

  it("treats a non-finite release as a standstill", () => {
    expect(linearEasing(Number.NaN)).toBe(linearEasing(0));
    expect(linearEasing(Number.POSITIVE_INFINITY)).toBe(linearEasing(0));
  });
});
