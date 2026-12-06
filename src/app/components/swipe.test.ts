import { describe, expect, it } from "vite-plus/test";

import {
  blocksDrawerSwipe,
  isClosingSwipe,
  rubberBand,
  swipeCommit,
  swipeSideOf,
  swipeTravel,
  velocityOver,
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

describe(swipeCommit, () => {
  it("stays open only past the midpoint", () => {
    expect(swipeCommit(143, 0, PANEL)).toBeFalsy();
    expect(swipeCommit(144, 0, PANEL)).toBeFalsy();
    expect(swipeCommit(145, 0, PANEL)).toBeTruthy();
    expect(swipeCommit(PANEL, 0, PANEL)).toBeTruthy();
  });

  it("lets a flick carry a short drag past the midpoint", () => {
    expect(swipeCommit(100, 0.5, PANEL)).toBeTruthy();
  });

  it("lets a flick the other way close a drag past the midpoint", () => {
    expect(swipeCommit(200, -0.5, PANEL)).toBeFalsy();
  });
});

describe(rubberBand, () => {
  it("leaves travel inside the panel untouched", () => {
    expect(rubberBand(0, PANEL)).toBe(0);
    expect(rubberBand(144, PANEL)).toBe(144);
    expect(rubberBand(PANEL, PANEL)).toBe(PANEL);
  });

  it("damps travel past either edge", () => {
    expect(rubberBand(-40, PANEL)).toBe(-10);
    expect(rubberBand(328, PANEL)).toBe(298);
  });
});

describe(blocksDrawerSwipe, () => {
  it("lets a swipe start on plain content", () => {
    const content = document.createElement("section");
    const text = document.createElement("p");

    content.append(text);

    expect(blocksDrawerSwipe(content)).toBeFalsy();
    expect(blocksDrawerSwipe(text)).toBeFalsy();
    expect(blocksDrawerSwipe(null)).toBeFalsy();
  });

  it("lets a swipe start on a control", () => {
    const range = document.createElement("input");
    range.type = "range";
    const label = document.createElement("label");
    label.append(range);
    const icon = document.createElement("span");
    const button = document.createElement("button");
    const link = document.createElement("a");
    link.href = "/sets";

    button.append(icon);

    expect(blocksDrawerSwipe(range)).toBeFalsy();
    expect(blocksDrawerSwipe(label)).toBeFalsy();
    expect(blocksDrawerSwipe(icon)).toBeFalsy();
    expect(blocksDrawerSwipe(button)).toBeFalsy();
    expect(blocksDrawerSwipe(link)).toBeFalsy();
  });

  it("blocks a swipe that starts inside an open dialog", () => {
    const portal = document.createElement("div");
    portal.dataset.dialogPortal = "";
    const popup = document.createElement("div");
    popup.setAttribute("role", "alertdialog");
    portal.append(popup);

    expect(blocksDrawerSwipe(popup)).toBeTruthy();
  });

  it("blocks a swipe that starts inside an open question sheet", () => {
    const sheet = document.createElement("div");
    sheet.dataset.slot = "question-sheet";
    sheet.dataset.open = "";
    const button = document.createElement("button");
    sheet.append(button);

    expect(blocksDrawerSwipe(button)).toBeTruthy();
  });
});

describe(velocityOver, () => {
  it("returns zero for an empty window", () => {
    expect(velocityOver([], 1000)).toBe(0);
  });

  it("ignores samples older than the window", () => {
    expect(velocityOver([{ t: 800, x: 0 }], 1000)).toBe(0);
  });

  it("ignores a stale last sample", () => {
    const samples = [
      { t: 920, x: 0 },
      { t: 940, x: 20 },
    ];
    expect(velocityOver(samples, 1000)).toBe(0);
  });

  it("ignores a short span", () => {
    const samples = [
      { t: 990, x: 0 },
      { t: 998, x: 20 },
    ];
    expect(velocityOver(samples, 1000)).toBe(0);
  });

  it("divides the distance by the span", () => {
    const samples = [
      { t: 960, x: 0 },
      { t: 1000, x: 40 },
    ];
    expect(velocityOver(samples, 1000)).toBe(1);
  });

  it("keeps the sign of a drag back", () => {
    const samples = [
      { t: 960, x: 40 },
      { t: 1000, x: 0 },
    ];
    expect(velocityOver(samples, 1000)).toBe(-1);
  });
});
