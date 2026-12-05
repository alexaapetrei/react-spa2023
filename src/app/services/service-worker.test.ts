import { describe, expect, it, vi } from "vite-plus/test";

import {
  installPreloadErrorHandler,
  startServiceWorker,
} from "./service-worker.ts";

const appWorkerScript = "https://example.com/sw.js";

const createLocation = () => ({
  href: "https://example.com/quiz",
  reload: vi.fn<() => void>(),
});

const worker = (scriptURL: string) => ({ scriptURL });

type FakeWorker = ReturnType<typeof worker>;

const registration = (
  active: FakeWorker | null,
  waiting: FakeWorker | null = null,
  installing: FakeWorker | null = null
) => ({
  active,
  installing,
  unregister: vi.fn<() => Promise<boolean>>(
    async () => await Promise.resolve(true)
  ),
  waiting,
});

type FakeRegistration = ReturnType<typeof registration>;

const createStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
};

const createServiceWorker = (
  list: FakeRegistration[],
  controller: FakeWorker | null = null
) => ({
  controller,
  getRegistrations: vi.fn<() => Promise<FakeRegistration[]>>(
    async () => await Promise.resolve(list)
  ),
  register: vi.fn<(scriptUrl: string) => Promise<FakeRegistration>>(
    async () => await Promise.resolve(registration(null))
  ),
});

describe("service worker registration", () => {
  it("registers the app worker once in production", async () => {
    const serviceWorker = createServiceWorker([]);
    const environment = {
      isProduction: true,
      location: createLocation(),
      serviceWorker,
      storage: createStorage(),
    };

    await startServiceWorker(environment);
    await startServiceWorker(environment);

    expect(serviceWorker.register).toHaveBeenCalledExactlyOnceWith("/sw.js");
    expect(serviceWorker.getRegistrations).not.toHaveBeenCalled();
  });

  it("unregisters only app-owned workers in development", async () => {
    const appRegistration = registration(worker(appWorkerScript));
    const foreignRegistration = registration(
      worker("https://example.com/other-sw.js")
    );
    const serviceWorker = createServiceWorker([
      appRegistration,
      foreignRegistration,
    ]);
    const environment = {
      isProduction: false,
      location: createLocation(),
      serviceWorker,
      storage: createStorage(),
    };

    await startServiceWorker(environment);

    expect(appRegistration.unregister).toHaveBeenCalledOnce();
    expect(foreignRegistration.unregister).not.toHaveBeenCalled();
    expect(serviceWorker.register).not.toHaveBeenCalled();
  });

  it("reloads at most once after a failed chunk load", () => {
    const target = new EventTarget();
    const location = createLocation();
    installPreloadErrorHandler({
      location,
      storage: createStorage(),
      target,
    });

    const first = new Event("vite:preloadError", { cancelable: true });
    const second = new Event("vite:preloadError", { cancelable: true });

    expect(target.dispatchEvent(first)).toBeFalsy();
    expect(target.dispatchEvent(second)).toBeFalsy();
    expect(location.reload).toHaveBeenCalledOnce();
  });
});
