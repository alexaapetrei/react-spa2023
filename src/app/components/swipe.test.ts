import { describe, expect, it } from "vite-plus/test";

import {
  isClosingSwipe,
  swipeCommits,
  swipeProgress,
  swipeSideOf,
  swipeTravel,
} from "./swipe.ts";

const PANEL = 288;

describe(swipeSideOf, () => {
  it("ignores movement below the threshold", () => {
    expect(swipeSideOf(6, 0)).toBeUndefined();
  });

  it("ignores a mostly vertical drag", () => {
    expect(swipeSideOf(40, 90)).toBeUndefined();
  });

  it("picks the side from the horizontal direction", () => {
    expect(swipeSideOf(40, 5)).toBe("left");
    expect(swipeSideOf(-40, 5)).toBe("right");
  });
});

describe(isClosingSwipe, () => {
  it("closes the left rail by dragging left", () => {
    expect(isClosingSwipe("left", -20)).toBeTruthy();
    expect(isClosingSwipe("left", 20)).toBeFalsy();
  });

  it("closes the right rail by dragging right", () => {
    expect(isClosingSwipe("right", 20)).toBeTruthy();
    expect(isClosingSwipe("right", -20)).toBeFalsy();
  });
});

describe(swipeTravel, () => {
  it("uses the drag direction for the side", () => {
    expect(swipeTravel(40, "left", false)).toBe(40);
    expect(swipeTravel(-40, "right", false)).toBe(40);
  });

  it("counts the opposite direction while closing", () => {
    expect(swipeTravel(-40, "left", true)).toBe(40);
    expect(swipeTravel(40, "right", true)).toBe(40);
  });
});

describe(swipeProgress, () => {
  it("opens from zero up to the panel width", () => {
    expect(swipeProgress(0, false, PANEL)).toBe(0);
    expect(swipeProgress(144, false, PANEL)).toBe(144);
    expect(swipeProgress(400, false, PANEL)).toBe(PANEL);
    expect(swipeProgress(-40, false, PANEL)).toBe(0);
  });

  it("shrinks from the panel width while closing", () => {
    expect(swipeProgress(0, true, PANEL)).toBe(PANEL);
    expect(swipeProgress(144, true, PANEL)).toBe(144);
    expect(swipeProgress(400, true, PANEL)).toBe(0);
  });
});

describe(swipeCommits, () => {
  it("commits past the midpoint", () => {
    expect(swipeCommits(143, PANEL)).toBeFalsy();
    expect(swipeCommits(145, PANEL)).toBeTruthy();
    expect(swipeCommits(288, PANEL)).toBeTruthy();
  });
});
