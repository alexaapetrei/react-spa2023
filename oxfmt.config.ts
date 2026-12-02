import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  ignorePatterns: ["tasks/**", "dist/**", "dev-dist/**", "public/**"],
});
