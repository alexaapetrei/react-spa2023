import { RouterProvider } from "@tanstack/react-router";
import React from "react";
import ReactDOM from "react-dom/client";
import { I18nextProvider } from "react-i18next";

import { ThemeProvider } from "./components/ui/theme-provider";
import i18n, { i18nReady } from "./i18n";
import { validateDraft } from "./lib/db/custom-question-codec";
import { addCustomQuestions } from "./lib/db/custom-questions";
import { migrateLegacy } from "./lib/db/migrate-legacy";
import { ready } from "./lib/db/runtime";
import { router } from "./router";

import "./index.css";

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => null);
  });
} else if ("serviceWorker" in navigator && import.meta.env.DEV) {
  void (async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const developmentWorkerUrl = new URL("/sw.js", window.location.href).href;
    const appRegistrations = registrations.filter((registration) =>
      [registration.active, registration.waiting, registration.installing].some(
        (worker) => worker?.scriptURL === developmentWorkerUrl
      )
    );
    if (appRegistrations.length === 0) {
      return;
    }

    await Promise.all(
      appRegistrations.map((registration) => registration.unregister())
    );

    const reloadKey = "dev-service-worker-removed";
    if (
      navigator.serviceWorker.controller?.scriptURL === developmentWorkerUrl &&
      !sessionStorage.getItem(reloadKey)
    ) {
      sessionStorage.setItem(reloadKey, "true");
      window.location.reload();
    }
  })();
}

const boot = async (): Promise<void> => {
  await i18nReady.catch(() => null);
  await ready().catch(() => null);
  await migrateLegacy(async (drafts) => {
    const valid = drafts.filter((draft) => {
      try {
        validateDraft(draft);
        return true;
      } catch {
        return false;
      }
    });
    if (valid.length > 0) {
      await addCustomQuestions(valid);
    }
  }).catch(() => null);

  const rootElement = document.querySelector("#root");
  if (rootElement === null) {
    throw new Error("Missing #root element");
  }

  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider
          defaultTheme="system"
          attribute="class"
          enableSystem
          disableTransitionOnChange
        >
          <RouterProvider router={router} />
        </ThemeProvider>
      </I18nextProvider>
    </React.StrictMode>
  );
};

void boot();
