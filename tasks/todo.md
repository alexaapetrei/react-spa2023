# TinyBase + toolchain: work log

Design and rationale: `tasks/plan.md`. Branch `tinybase-state-layer`, worktree
`/home/alapet/worktrees/react-spa2023-tinybase`.

## Phase 1 — Foundation

- [x] **Vite+ 1.8.0** — `vite-plus@1.8.0`, `vite` pinned to core 8.3.8001, Oxlint 1.94, Oxfmt 0.79,
      Vitest 5.1.1. PWA build verified: 617 precache entries, 582 images, four language chunks.
- [x] **App dependencies** — React 19.3, TanStack Router 1.170, Tailwind 4.3, Radix 1.3,
      lucide 1.85, i18next 27 + react-i18next 18. Brand icons kept as inline SVG.
- [x] **TypeScript 7.0.2** — `baseUrl` removed, ES2022/ES2023, `verbatimModuleSyntax`,
      `vp check` type-checks through tsgolint. Zero errors.
- [x] **Store contract** — `src/lib/db/{schema,types,keys,store,persist,runtime}.ts`, plain `Store`
      (not mergeable), idempotent `ready()`/`dispose()`.
- [x] **Test harness** — Vitest via `vite-plus/test`, jsdom, fake-indexeddb.

## Phase 2 — Storage slices

- [x] **Corpus ingest + search** — 3,854 questions merged from four language files, folded
      `search` cell, 500-row chunked seed, 633 ms on the real dataset, idempotent.
- [x] **Media store** — SHA-256 ids in `urssur-media-v1`, dedupe, sweep, quota, object-URL LRU.
- [x] **Progress** — one row per answered question, stable snapshot, same consumer API.

## Phase 3 — Authoring and migration

- [x] **Custom questions** — metadata plus one content row per language, images by id,
      category change re-keys progress in one transaction, explicit draft ids honored.
- [x] **Search** — `searchCustom` mirrors `searchCorpus`; panel merges and ranks both.
- [x] **Zip** — v1 format preserved, deterministic filenames; image bytes now round-trip
      (`new Blob([Uint8Array])` instead of a stringified array).
- [x] **Legacy migration** — localStorage arrays, legacy question array, old IDB record with
      inline blobs and data URLs; idempotent, versioned, old data untouched.

## Phase 4 — Integration

- [x] **Boot gate** — `main.tsx` waits for i18n and `ready()`, runs the migration with a
      validating writer, then renders.
- [x] **Router** — loaders read the seeded corpus store; no runtime JSON imports.
- [x] **UI swap** — authoring page, quiz view, sidebars, finished card on the new modules.
- [x] **Deletions** — old store, adapter, and hooks removed.
- [x] **Search route** — `/search`, results deep-link to the exact question index.
- [ ] **Offline / quota / two-tab verification** — needs a real browser: cold start offline,
      seed offline, add a question with an image offline, reload, two tabs, 50-image import.
- [ ] **Two-tab policy** — the runtime stops auto-loading, so a second tab does not observe
      writes. Decide between `navigator.locks` single-writer and reload-on-broadcast.

## Phase 5 — Tooling

- [x] **Ultracite v8** — `@cloudflare/oxlint-config` base, React/TanStack/Vitest presets,
      Oxfmt. Ultracite provides rule presets; Vite+ owns lint/format/typecheck/test/build.
- [x] **653 violations cleared** across source and tests with no rule disabled, no suppression
      comments and no weakened assertions.
- [x] **Dead weight removed** — sidebar cookie write (nothing reads it), `TESTcatego.js`.

## Gate

- [x] `vp check` — 0 errors
- [x] `vp check --no-fmt --no-lint` — 0 type errors
- [x] `vp test` — 14 files, 142 tests
- [x] `vp build` — 617 precache entries
- [ ] Offline matrix in a real browser
