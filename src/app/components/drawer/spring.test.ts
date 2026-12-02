import { describe, expect, it } from "vite-plus/test";

import type { SpringState } from "./spring.ts";
import {
  SPRING_MAX_STEP,
  springFrom,
  springSettled,
  springStep,
} from "./spring.ts";

const FRAME = 1 / 60;

const PANEL = 288;

const TOLERANCE = 0.5;

const FRAME_LIMIT = 600;

interface SpringRun {
  readonly frames: number;
  readonly peak: number;
  readonly state: SpringState;
}

const simulate = (
  start: SpringState,
  target: number,
  limit: number
): SpringRun => {
  let state = start;
  let frames = 0;
  let peak = start.x;
  while (frames < limit && !springSettled(state, target)) {
    state = springStep(state, target, FRAME);
    frames += 1;
    peak = Math.max(peak, state.x);
  }
  return { frames, peak, state };
};

const framesToReach = (
  start: SpringState,
  target: number,
  tolerance: number
): number => {
  let state = start;
  let frames = 0;
  while (frames < FRAME_LIMIT && Math.abs(state.x - target) >= tolerance) {
    state = springStep(state, target, FRAME);
    frames += 1;
  }
  return frames;
};

describe(springFrom, () => {
  it("converts release velocity from px/ms to px/s", () => {
    expect(springFrom(12, 0.5)).toStrictEqual({ x: 12, vel: 500 });
  });
});

describe(springStep, () => {
  it("settles a full open without passing the panel edge", () => {
    const { frames, peak, state } = simulate(
      springFrom(0, 0),
      PANEL,
      FRAME_LIMIT
    );
    expect(frames).toBeLessThan(120);
    expect(peak).toBeLessThanOrEqual(PANEL + 1);
    expect(springSettled(state, PANEL)).toBeTruthy();
  });

  it("settles a full close without passing the closed edge", () => {
    const { frames, peak, state } = simulate(
      springFrom(PANEL, 0),
      0,
      FRAME_LIMIT
    );
    expect(frames).toBeLessThan(120);
    expect(peak).toBeLessThanOrEqual(PANEL);
    expect(springSettled(state, 0)).toBeTruthy();
  });

  it("reaches the panel sooner with a faster release", () => {
    const fast = framesToReach(springFrom(0, 1), PANEL, TOLERANCE);
    const slow = framesToReach(springFrom(0, 0.1), PANEL, TOLERANCE);
    expect(fast).toBeLessThan(FRAME_LIMIT);
    expect(fast).toBeLessThan(slow);
  });

  it("clamps a long frame to the maximum step", () => {
    const start = { x: 0, vel: 0 };
    expect(springStep(start, PANEL, 1000)).toStrictEqual(
      springStep(start, PANEL, SPRING_MAX_STEP)
    );
  });

  it("keeps a very long frame finite", () => {
    const step = springStep({ x: 0, vel: 0 }, PANEL, 1_000_000);
    expect(Number.isFinite(step.x)).toBeTruthy();
    expect(Number.isFinite(step.vel)).toBeTruthy();
  });
});

describe(springSettled, () => {
  it("reports settled just inside the distance threshold", () => {
    expect(springSettled({ x: PANEL - 0.4, vel: 0 }, PANEL)).toBeTruthy();
  });

  it("reports unsettled just outside the distance threshold", () => {
    expect(springSettled({ x: PANEL - 0.6, vel: 0 }, PANEL)).toBeFalsy();
  });

  it("reports settled just inside the speed threshold", () => {
    expect(springSettled({ x: PANEL, vel: 4.9 }, PANEL)).toBeTruthy();
    expect(springSettled({ x: PANEL, vel: -4.9 }, PANEL)).toBeTruthy();
  });

  it("reports unsettled just outside the speed threshold", () => {
    expect(springSettled({ x: PANEL, vel: 5.1 }, PANEL)).toBeFalsy();
    expect(springSettled({ x: PANEL, vel: -5.1 }, PANEL)).toBeFalsy();
  });
});
