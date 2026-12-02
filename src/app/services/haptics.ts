const canVibrate = (): boolean =>
  typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

const vibrate = (pattern: number | readonly number[]): void => {
  if (canVibrate()) {
    navigator.vibrate(pattern as number | number[]);
  }
};

export const tick = (): void => vibrate(8);

export const drawerOpened = (): void => vibrate([0, 10]);

export const drawerClosed = (): void => vibrate([0, 6]);
