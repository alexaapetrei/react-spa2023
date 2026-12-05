import { fileURLToPath, URL } from "node:url";

import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import ultraciteFormatting from "ultracite/oxfmt";
import ultraciteCore from "ultracite/oxlint/core";
import ultraciteReact from "ultracite/oxlint/react";
import ultraciteTanstack from "ultracite/oxlint/tanstack";
import ultraciteVitest from "ultracite/oxlint/vitest";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";

const disablePwaInDev: Plugin = {
  name: "disable-pwa-in-dev",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const pathname = request.url?.split("?")[0];
      if (pathname === "/sw.js" || pathname === "/site.webmanifest") {
        response.statusCode = 404;
        response.end("Not Found");
        return;
      }
      next();
    });
  },
  transformIndexHtml(html) {
    return html.replace(/\s*<link\b[^>]*\brel=["']manifest["'][^>]*>\s*/iu, "");
  },
};

export default defineConfig(({ command, mode }) => ({
  lint: {
    env: ultraciteCore.env,
    extends: [
      ultraciteCore,
      ultraciteReact,
      ultraciteTanstack,
      ultraciteVitest,
    ],
    ignorePatterns: [
      ...ultraciteCore.ignorePatterns,
      "public/**",
      "dist/**",
      "dev-dist/**",
      "tasks/**",
    ],
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        files: ["**/*.{ts,tsx}"],
        rules: { "no-redeclare": "off" },
      },
      {
        files: ["src/app/**/[A-Z]*.ts"],
        rules: { "unicorn/filename-case": "off" },
      },
      // These modules forward existing promises. `async` wrappers change
      // promise identity and scheduling, so keep the original contracts and
      // await only where try/catch error handling needs it.
      {
        files: ["src/lib/db/media.ts"],
        rules: {
          "typescript/promise-function-async": "off",
          "typescript/return-await": ["error", "in-try-catch"],
        },
      },
      {
        files: [
          "src/app/services/user-data.ts",
          "src/lib/db/custom-questions.ts",
        ],
        rules: { "typescript/promise-function-async": "off" },
      },
    ],
  },
  fmt: {
    ...ultraciteFormatting,
    ignorePatterns: ["tasks/**", "dist/**", "dev-dist/**", "public/**"],
  },
  staged: {
    "*": "vp check --fix",
  },
  server: {
    host: "0.0.0.0",
    port: 3030,
    allowedHosts: [".trycloudflare.com", "100.105.122.78"],
    fs: {
      allow: [".."],
    },
  },
  preview: {
    port: 3031,
  },
  build: {
    rollupOptions: {
      input: fileURLToPath(new URL("index.html", import.meta.url)),
      output: {
        manualChunks: undefined,
      },
    },
  },
  resolve: {
    // Native tsconfig path resolution — replaces the vite-tsconfig-paths plugin
    tsconfigPaths: true,
    alias: {
      "@": fileURLToPath(new URL("src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
  },
  plugins: [
    tailwindcss(),
    ...(command === "serve"
      ? [DevToolsVite.plugin({ dispatch: true }), disablePwaInDev]
      : []),
    ...(command === "build" && mode === "production"
      ? [
          VitePWA({
            registerType: "autoUpdate",
            injectRegister: null,
            includeAssets: [
              "favicon.ico",
              "apple-touch-icon.png",
              "mask-icon.svg",
            ],
            workbox: {
              // Precache everything: app shell + all 576 question images.
              // Offline-first means the full dataset must be available at install time.
              globPatterns: [
                "**/*.{js,css,html,json,svg,png,jpg,jpeg,ico,webmanifest,txt,woff2}",
              ],
              maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
              // SPA fallback for offline deep-links
              navigateFallback: "/index.html",
              navigateFallbackDenylist: [/^\/__/u],
            },
            manifest: {
              name: "UrsSur",
              short_name: "UrsSur",
              scope: "/",
              start_url: "/",
              orientation: "any",
              icons: [
                {
                  src: "/android-chrome-192x192.png",
                  sizes: "192x192",
                  type: "image/png",
                },
                {
                  src: "/android-chrome-512x512.png",
                  sizes: "512x512",
                  type: "image/png",
                },
              ],
              theme_color: "#82ff89",
              background_color: "#82ff89",
              display: "standalone",
            },
          }),
        ]
      : []),
  ],
}));
