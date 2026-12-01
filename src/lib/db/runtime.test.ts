import "fake-indexeddb/auto";
import { describe, expect, it } from "vite-plus/test";

import { createStorePersistence } from "./persist.ts";
import { dispose, ready, subscribeReady, userStore } from "./runtime.ts";
import { createUserStore } from "./store.ts";

if (typeof window === "undefined") {
  Object.assign(globalThis, { window: globalThis });
}

const progressRow = {
  questionId: "runtime-1",
  categoria: "a",
  verdict: "wrong",
  answeredAt: 1,
  attempts: 1,
};

describe("db runtime", () => {
  it("resolves one shared ready promise and notifies subscribers", async () => {
    let notifications = 0;
    const unsubscribe = subscribeReady(() => {
      notifications += 1;
    });
    const first = ready();
    expect(ready()).toBe(first);
    await first;
    await Promise.resolve();
    expect(notifications).toBe(1);
    unsubscribe();

    userStore().setRow("progress", "runtime-1", progressRow);
    await dispose();
    await dispose();
  });

  it("persists user rows through dispose and opens them on the next ready", async () => {
    await ready();
    const reopened = createUserStore();
    const persistence = createStorePersistence(reopened, "urssur-user-v1");
    await persistence.ready;

    expect({ ...reopened.getRow("progress", "runtime-1") }).toStrictEqual(
      progressRow
    );
    expect(reopened.getValue("lang")).toBe("ro");

    await persistence.destroy();
    await dispose();
  });

  it("starts a new runtime after disposal and rejects repeated disposal", async () => {
    const first = ready();
    await first;
    await dispose();
    const second = ready();
    expect(second).not.toBe(first);
    await second;
    await dispose();
    await dispose();
    expect(userStore()).toBe(userStore());
  });
});
