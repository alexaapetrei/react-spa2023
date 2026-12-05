const TEXT_ENTRY_SELECTOR = "input, textarea, [contenteditable='true']";
const VIEW_EDGE = 24;
const HEADER_GUARD = 64;
const SETTLE_MS = 150;

interface VisibleBand {
  readonly top: number;
  readonly bottom: number;
}

const isElement = (value: EventTarget): value is HTMLElement =>
  "matches" in value;

const textEntryOf = (target: EventTarget | null): HTMLElement | null =>
  target !== null && isElement(target) && target.matches(TEXT_ENTRY_SELECTOR)
    ? target
    : null;

const visibleBand = (): VisibleBand => {
  const { visualViewport } = window;
  if (!visualViewport) {
    return { top: HEADER_GUARD, bottom: window.innerHeight - VIEW_EDGE };
  }
  return {
    top: visualViewport.offsetTop + HEADER_GUARD,
    bottom: visualViewport.offsetTop + visualViewport.height - VIEW_EDGE,
  };
};

const scrollDelta = (rect: DOMRect, band: VisibleBand): number => {
  if (rect.height >= band.bottom - band.top) {
    return rect.top - band.top;
  }
  if (rect.bottom > band.bottom) {
    return rect.bottom - band.bottom;
  }
  if (rect.top < band.top) {
    return rect.top - band.top;
  }
  return 0;
};

const fixedAncestorOf = (element: HTMLElement): HTMLElement | null => {
  let node = element.parentElement;
  while (node !== null && node !== document.body) {
    if (getComputedStyle(node).position === "fixed") {
      return node;
    }
    node = node.parentElement;
  }
  return null;
};

const scrollableAncestorOf = (element: HTMLElement): HTMLElement | null => {
  let node = element.parentElement;
  while (node !== null && node !== document.body) {
    const { overflowY } = getComputedStyle(node);
    if (
      (overflowY === "auto" ||
        overflowY === "scroll" ||
        overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
};

const revealWithinFixed = (field: HTMLElement): void => {
  if (typeof field.scrollIntoView === "function") {
    field.scrollIntoView({ block: "nearest" });
    return;
  }
  const scroller = scrollableAncestorOf(field);
  if (scroller === null) {
    return;
  }
  const rect = field.getBoundingClientRect();
  const bounds = scroller.getBoundingClientRect();
  let delta = 0;
  if (rect.bottom > bounds.bottom) {
    delta = rect.bottom - bounds.bottom;
  } else if (rect.top < bounds.top) {
    delta = rect.top - bounds.top;
  }
  if (Math.abs(delta) >= 1) {
    scroller.scrollTop += delta;
  }
};

const reveal = (field: HTMLElement): void => {
  if (fixedAncestorOf(field) !== null) {
    revealWithinFixed(field);
    return;
  }
  const delta = scrollDelta(field.getBoundingClientRect(), visibleBand());
  if (Math.abs(delta) < 1) {
    return;
  }
  window.scrollBy({ top: delta, behavior: "smooth" });
};

export const installKeyboardReveal = (): (() => void) => {
  let timer = 0;

  const schedule = (field: HTMLElement): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      reveal(field);
    }, SETTLE_MS);
  };

  const onFocusIn = (event: FocusEvent): void => {
    const field = textEntryOf(event.target);
    if (field !== null) {
      schedule(field);
    }
  };

  const onFocusOut = (event: FocusEvent): void => {
    if (textEntryOf(event.target) !== null) {
      window.clearTimeout(timer);
    }
  };

  const onViewportChange = (): void => {
    const field = textEntryOf(document.activeElement);
    if (field !== null) {
      schedule(field);
    }
  };

  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  window.visualViewport?.addEventListener("resize", onViewportChange);

  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    window.visualViewport?.removeEventListener("resize", onViewportChange);
  };
};
