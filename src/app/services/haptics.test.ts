import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { answerMatched, drawerClosed, drawerOpened, tick } from "./haptics.ts";

const original = Object.getOwnPropertyDescriptor(navigator, "vibrate");

const stub = (impl: ((pattern: number | number[]) => boolean) | null): void => {
  if (impl === null) {
    Reflect.deleteProperty(navigator, "vibrate");
    return;
  }
  Object.defineProperty(navigator, "vibrate", {
    configurable: true,
    writable: true,
    value: impl,
  });
};

describe("haptics", () => {
  afterEach(() => {
    if (original === undefined) {
      Reflect.deleteProperty(navigator, "vibrate");
    } else {
      Object.defineProperty(navigator, "vibrate", original);
    }
    vi.restoreAllMocks();
  });

  it("does nothing where the platform has no vibration", () => {
    stub(null);

    expect(() => {
      tick();
      drawerOpened();
      drawerClosed();
    }).not.toThrow();
  });

  it("asks for a short tick when an answer is pressed", () => {
    const vibrate = vi.fn<(pattern: number | number[]) => boolean>(() => true);
    stub(vibrate);

    tick();

    expect(vibrate).toHaveBeenCalledWith(8);
  });

  it("distinguishes opening from closing the drawer", () => {
    const vibrate = vi.fn<(pattern: number | number[]) => boolean>(() => true);
    stub(vibrate);

    drawerOpened();
    drawerClosed();

    expect(vibrate.mock.calls).toStrictEqual([[[0, 10]], [[0, 6]]]);
  });
});
