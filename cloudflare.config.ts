import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "react-spa2023",
    compatibilityDate: "2026-10-18",
    assets: {
      notFoundHandling: "single-page-application",
    },
  },
});
