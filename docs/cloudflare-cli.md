# Cloudflare CLI

`cf migrate` generated `cloudflare.config.ts` and added Cloudflare Vite plugin 2. The Worker stays named `react-spa2023` with compatibility date `2026-10-18` and SPA asset fallback. The Wrangler config remains for older tooling.

Use Node `^22.23.0 || ^24.22.0 || ^26.12.0` and install dependencies with `vp install`.

- Develop: `vp run dev`.
- Build: `vp run build`.
- Validate deployment without uploading: `vp exec cf deploy --dry-run --prebuilt` after building.
- Deploy through the existing Git workflow. Set the Cloudflare Git deploy command to `npx cf deploy --prebuilt` when this migration reaches its deployment branch.

Build artifacts now live under `.cloudflare/output/v1/workers/default/assets`, including the PWA files. Update consumers of the former `dist` output when adopting this branch. `cf deploy` builds by default; `--prebuilt` uses the output from the Git build step.

See the [migration guide](https://developers.cloudflare.com/cf/wrangler/migrate/) and [project lifecycle](https://developers.cloudflare.com/cf/projects/).
