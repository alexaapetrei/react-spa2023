const serviceWorkerPath = "/sw.js";
const devReloadKey = "dev-service-worker-removed";
const preloadReloadKey = "vite-preload-error-reloaded";

interface ServiceWorkerLike {
  readonly controller: { readonly scriptURL: string } | null;
  getRegistrations: () => Promise<readonly RegistrationLike[]>;
  register: (scriptUrl: string) => Promise<RegistrationLike>;
}

interface RegistrationLike {
  readonly active: { readonly scriptURL: string } | null;
  readonly waiting: { readonly scriptURL: string } | null;
  readonly installing: { readonly scriptURL: string } | null;
  unregister: () => Promise<boolean>;
}

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

interface LocationLike {
  readonly href: string;
  reload: () => void;
}

export interface ServiceWorkerEnvironment {
  readonly isProduction: boolean;
  readonly location: LocationLike;
  readonly serviceWorker: ServiceWorkerLike;
  readonly storage: StorageLike;
}

export interface PreloadErrorEnvironment {
  readonly location: LocationLike;
  readonly storage: StorageLike;
  readonly target: EventTarget;
}

const appWorkerUrl = (location: LocationLike): string =>
  new URL(serviceWorkerPath, location.href).href;

const ownsAppWorker = (
  registration: RegistrationLike,
  appWorker: string
): boolean =>
  [registration.active, registration.waiting, registration.installing].some(
    (worker) => worker?.scriptURL === appWorker
  );

const reloadOnce = (
  storage: StorageLike,
  location: LocationLike,
  key: string
): boolean => {
  if (storage.getItem(key) !== null) {
    return false;
  }
  storage.setItem(key, "true");
  location.reload();
  return true;
};

const unregisterAppWorkers = async (
  environment: ServiceWorkerEnvironment
): Promise<void> => {
  const appWorker = appWorkerUrl(environment.location);
  const registrations = await environment.serviceWorker.getRegistrations();
  const appRegistrations = registrations.filter((registration) =>
    ownsAppWorker(registration, appWorker)
  );

  await Promise.all(
    appRegistrations.map(
      async (registration) => await registration.unregister()
    )
  );

  if (environment.serviceWorker.controller?.scriptURL === appWorker) {
    reloadOnce(environment.storage, environment.location, devReloadKey);
  }
};

const registrations = new WeakMap<
  ServiceWorkerLike,
  Promise<RegistrationLike | null>
>();

const registerAppWorker = async (
  environment: ServiceWorkerEnvironment
): Promise<RegistrationLike | null> => {
  const existing = registrations.get(environment.serviceWorker);
  if (existing !== undefined) {
    return await existing;
  }

  const registration = environment.serviceWorker
    .register(serviceWorkerPath)
    .catch(() => null);
  registrations.set(environment.serviceWorker, registration);
  return await registration;
};

export const startServiceWorker = async (
  environment: ServiceWorkerEnvironment
): Promise<void> => {
  if (environment.isProduction) {
    await registerAppWorker(environment);
    return;
  }
  await unregisterAppWorkers(environment);
};

export const installPreloadErrorHandler = (
  environment: PreloadErrorEnvironment
): (() => void) => {
  const handler = (event: Event): void => {
    event.preventDefault();
    reloadOnce(environment.storage, environment.location, preloadReloadKey);
  };

  environment.target.addEventListener("vite:preloadError", handler);
  return () => {
    environment.target.removeEventListener("vite:preloadError", handler);
  };
};
