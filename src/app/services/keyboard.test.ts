import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { installKeyboardReveal } from "@/app/services/keyboard";

interface ViewportStub {
  readonly listeners: Set<() => void>;
  setHeight: (height: number) => void;
}

const installViewport = (height: number): ViewportStub => {
  const listeners = new Set<() => void>();
  const viewport = {
    height,
    offsetTop: 0,
    addEventListener: (_type: string, listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      listeners.delete(listener);
    },
  };
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: viewport,
  });
  return {
    listeners,
    setHeight: (next) => {
      viewport.height = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
};

const fields: HTMLElement[] = [];

const createField = (top: number, height: number): HTMLInputElement => {
  const field = document.createElement("input");
  field.getBoundingClientRect = () => new DOMRect(0, top, 200, height);
  document.body.append(field);
  fields.push(field);
  return field;
};

const focus = (field: HTMLElement): void => {
  field.focus();
  vi.advanceTimersByTime(150);
};

const scrollSpy = () => vi.spyOn(window, "scrollBy").mockReturnValue(undefined);

describe(installKeyboardReveal, () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, "visualViewport");
    for (const field of fields.splice(0)) {
      field.remove();
    }
  });

  it("scrolls a field the keyboard would cover into view", () => {
    vi.useFakeTimers();
    installViewport(400);
    const scrollBy = scrollSpy();
    const stop = installKeyboardReveal();
    try {
      focus(createField(420, 44));

      expect(scrollBy.mock.calls[0]?.[0]).toStrictEqual({
        top: 88,
        behavior: "smooth",
      });
    } finally {
      stop();
    }
  });

  it("leaves an already visible field where it is", () => {
    vi.useFakeTimers();
    installViewport(400);
    const scrollBy = scrollSpy();
    const stop = installKeyboardReveal();
    try {
      focus(createField(120, 44));

      expect(scrollBy).toHaveBeenCalledTimes(0);
    } finally {
      stop();
    }
  });

  it("pulls a field out from under the sticky header", () => {
    vi.useFakeTimers();
    installViewport(400);
    const scrollBy = scrollSpy();
    const stop = installKeyboardReveal();
    try {
      focus(createField(10, 44));

      expect(scrollBy.mock.calls[0]?.[0]).toStrictEqual({
        top: -54,
        behavior: "smooth",
      });
    } finally {
      stop();
    }
  });

  it("reveals the focused field again when the keyboard opens", () => {
    vi.useFakeTimers();
    const viewport = installViewport(800);
    const scrollBy = scrollSpy();
    const stop = installKeyboardReveal();
    try {
      focus(createField(600, 44));
      expect(scrollBy).toHaveBeenCalledTimes(0);

      viewport.setHeight(400);
      vi.advanceTimersByTime(150);

      expect(scrollBy.mock.calls[0]?.[0]).toStrictEqual({
        top: 268,
        behavior: "smooth",
      });
    } finally {
      stop();
    }
  });

  it("ignores fields that do not take text", () => {
    vi.useFakeTimers();
    installViewport(400);
    const scrollBy = scrollSpy();
    const stop = installKeyboardReveal();
    try {
      const button = document.createElement("button");
      document.body.append(button);
      fields.push(button);
      focus(button);

      expect(scrollBy).toHaveBeenCalledTimes(0);
    } finally {
      stop();
    }
  });

  it("stops revealing once uninstalled", () => {
    vi.useFakeTimers();
    installViewport(400);
    const scrollBy = scrollSpy();
    const stop = installKeyboardReveal();
    stop();

    focus(createField(420, 44));

    expect(scrollBy).toHaveBeenCalledTimes(0);
  });
});
