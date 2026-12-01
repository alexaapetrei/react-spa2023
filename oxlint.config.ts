import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import react from "ultracite/oxlint/react";
import tanstack from "ultracite/oxlint/tanstack";
import vitest from "ultracite/oxlint/vitest";

export default defineConfig({
  env: core.env,
  extends: [cloudflare, core, react, tanstack, vitest],
  ignorePatterns: [
    ...core.ignorePatterns,
    "public/**",
    "dist/**",
    "dev-dist/**",
    "tasks/**",
  ],
  options: { typeAware: false },
  overrides: [
    {
      files: ["src/app/**/[A-Z]*.ts"],
      rules: { "unicorn/filename-case": "off" },
    },
  ],
});
