# Implementation Plan: TinyBase state layer + Vite+ 1.8 + TypeScript 7

Source: conversation plan (2026-12-01), revised to ingest the full question corpus.

Worktree: `/home/alapet/worktrees/react-spa2023-tinybase`
Branch: `tinybase-state-layer` (off `main` @ `230ba06`)

## Overview

Replace the hand-written `localStorage` + single-record IndexedDB state with TinyBase 10.1.0,
persisted to IndexedDB, and ingest the full built-in question corpus so every question is
queryable and searchable from the store. Images stay out of TinyBase: metadata in a table,
bytes in a sibling IndexedDB blob store, addressed by content hash.

Move the project from Vite+ 1.3.0 to 1.8.0 with `vp migrate`, then to TypeScript 7.0.2 and
turn on `vp check` type-checking, which today cannot run because the config uses the removed
`baseUrl` option. Toolchain first, so every later task validates against the same commands.

## Current state (verified)

| Concern | Now | Where |
| --- | --- | --- |
| Progress | `localStorage["state"]` = `{corecte[], gresite[]}` | `src/lib/local-store.ts` (86 LOC) |
| Custom questions | One IndexedDB record holding an array, inline `Blob`s | `src/lib/custom-questions-store.ts` (305 LOC) |
| Language | `localStorage["i18nLanguage"]` | `src/i18n.ts` |
| Built-in content | 4 JSON files, lazy-imported per language | `src/data/catego*.json` (4.8 MB) |
| Built-in images | `public/img`, Workbox-precached | 582 files, 7.5 MB |
| Custom images | WebP, max 1024 px, q 0.82 | `src/pages/custom-questions.tsx:59` |

Consumers: progress in 3 files, custom questions in 4, images in 3.

Versions: Vite+ **1.3.0** local, global `vp` already **1.8.0** (latest, published 2026-11-24;
bundles Vite core 8.3.8001, Vitest 5.1.1, Oxlint 1.94.0, Oxfmt 0.79.0, tsrs 7.1.0-beta).
The manifest aliases `vite` to `@voidzero-dev/vite-plus-core@latest` while pinning `vite-plus@^1.3.0`
— a mismatched pair the upgrade resolves. TinyBase latest = 10.1.0 (same as `vacation-planner`).
TypeScript latest = 7.0.2; repo installs 5.9.3 and declares `^5.0.2`. `tsc --noEmit` today reports
58 error lines. `vp check` does not type-check because `lint.options.typeAware/typeCheck` are not
enabled. Node runtime is 26.14.0 (`.nvmrc` says 24, both supported by Vite+ 1.8).

## Architecture decisions

### 1. Two TinyBase stores, not one

The IndexedDB persister serialises the **whole content** into `{k: tableId, v: rows}` records on
every save (`tinybase/persisters/persister-indexed-db/index.js` → `setPersisted` → `getContent`).
With the corpus in the same store, every answered question would rewrite ~5 MB of question rows.

- **Corpus store** — `urssur-corpus-v1`, table `questions` (3,854 rows, one row per question,
  cells per language). Written only by the seeder. Read-only during normal use.
- **User store** — `urssur-user-v1`, tables `progress`, `customQuestions`, `customContent`,
  `media`, plus values. Small, written often.

Both stores are created by one module and exposed through one `ready` promise. The quiz reads
from the corpus store instead of dynamic-importing JSON, so language switching stops hitting
the network cache and there is one source of truth after seeding.

### 2. Images are binary, outside TinyBase

TinyBase cells are JSON. `media` holds `{mime, bytes, width, height, createdAt}`; the blob lives
in `urssur-media-v1` → object store `blobs`, keyed by `sha256Hex(bytes)`. Same image reused
across languages/answers is stored once. Built-in question images are untouched: they stay in
`public/img`, referenced by the existing `i` field, and remain Workbox-precached.

### 3. Corpus row shape

One row per question, language content in object cells, plus a normalized `search` cell:

```
questions { id, categoria, correct, i?, ro: {q, ans}, en: {...}, de: {...}, hu: {...}, search }
```

- 3,854 rows instead of ~15,400 (question × language).
- Language switch reads a different cell; no reload, no index by language needed.
- `search` = lowercased, diacritic-folded concatenation of all languages + category, so a single
  scan answers cross-language queries.
- Custom questions are **not** written here (would rewrite the big table). They live in
  `customContent`, and search merges both result sets.

### 4. Progress as rows

`progress { questionId, categoria, verdict, answeredAt, attempts }`, row id = question id.
Replaces two arrays scanned on every render. Indexes: `byCategoria`, `byVerdict`. Metrics provide
per-category counts; totals still come from corpus counts.

### 5. Seeding

`seedCorpus()` runs when `values.datasetVersion !== DATASET_VERSION` in the user store:

- reads the four bundled JSON files (still SW-precached, so it works offline),
- writes in chunks of 500 rows inside `store.transaction`, yielding between chunks,
- sets `datasetVersion` only after all chunks commit,
- exposes `seedProgress` so the UI can show a first-run indicator instead of blocking silently.

Re-seed on data change = delete + reinsert built-in rows; progress keys stay valid because ids are
stable. Target: < 1.5 s on a mid-range phone, measured in the verification task.

### 6. Legacy data is migrated, never deleted

`migrateLegacy()` reads `localStorage["state"]`, `localStorage["custom-questions"]`, and the old
`urssur-custom-questions` DB (inline Blobs and `data:` forms), writes rows into the user store and
blobs into the media store, then sets `legacyMigrationVersion`. Old data is left in place.
Idempotent; a corrupt legacy value cannot block boot.

### 7. Boot gate and API compatibility

`main.tsx` awaits `ready` (stores open, schema applied, legacy migration done) before the first
render; the corpus seeds in the background after first paint. Domain modules keep their current
exported names (`useProgress`, `recordAnswer`, `clearCategory`, `clearAllProgress`,
`useCustomQuestions`, `add/update/removeCustomQuestion`) so components change minimally.

### 8. Search surface

`searchCorpus(query, lang)` over the corpus `search` cell and `searchCustom(query, lang)` over
`customContent`, merged and ranked by match position. A minimal `/search` route is part of the
work, not a follow-up: a search box, debounced results grouped by category, each row opening the
set at that question.

### 9. Toolchain: Vite+ 1.8.0, then TypeScript 7.0.2

`vacation-planner` is the reference: `vite-plus@1.8.0`, `vite` aliased to
`@voidzero-dev/vite-plus-core@8.3.8001`, `typescript@^7.0.2`, `lint.options.typeCheck`, `fmt: {}`,
no `vitest` dependency.

Vite+ upgrade:

- Global `vp upgrade` is a no-op (already 1.8.0). The project is what lags.
- Run `vp migrate --no-interactive` from the worktree root. Because the project already depends on
  `vite-plus`, this is an upgrade-only pass: re-pin `vite-plus` and the `vite` alias to the 1.8.0
  toolchain, then install. It deliberately skips agent/editor/hook rewrites.
- Commit the resulting formatting churn separately (Oxfmt 0.73 → 0.79, Oxlint 1.88 → 1.94) so the
  feature diff stays readable and delegates don't fight unrelated reformatting.
- Tests come from `vite-plus/test`, not `vitest`. `vp test` resolves the bundled runner, so the
  stray `import ... from "vitest"` is a type error with no installed package.
- Test and lint configuration belongs in `vite.config.ts` (`test`, `lint`, `fmt`), not
  `vitest.config.ts`.

App dependencies (same PR, ordered commits so a break is attributable):

| Package | Now → | Risk |
| --- | --- | --- |
| `react` / `react-dom` / `@types` | 19.2.4 → 19.3.1 | low, minor |
| `@tanstack/react-router` | 1.132.0 → 1.170.46 | low, minor |
| `tailwindcss` / `@tailwindcss/vite` | 4.2.2 → 4.3.5 | low, minor |
| `@radix-ui/react-dialog`, `radix-ui` | 1.1.15 / 1.8.1 → 1.3.1 | low |
| `lucide-react` | 0.545 → 1.85 | medium: major, renamed/removed icons; type-check catches every miss |
| `i18next` | 23.16.8 → 27.2.10 | medium: three majors. `fallbackLng` is already explicit, no typed resources, no `compatibilityJSON`, so the defaults that changed do not apply here; run once with `debug: true` and watch for empty-string fallbacks |
| `react-i18next` | 13.5.0 → 18.0.3 | forced by i18next 27 (`peer >= 27.0.1`); it is the only supported pairing |
| `@vitejs/plugin-react`, `@types/react*`, `shadcn` | patch/minor | low |

`i18next-browser-languagedetector` 8.2.1 → 8.3.1 and `cn` 0.5.0 → 0.5.2 are trivial bumps.
`vite-plugin-pwa` is already on its latest (2.0.0) and declares Vite 8 support.

TypeScript 7:

- Remove `baseUrl` (removed in TS 7); `paths` become relative to the tsconfig. `vp migrate --full`
  can do this, but `--full` also rewrites agent/editor files, so it is a manual edit here.
- `target ES2022`, `lib ES2023`, `verbatimModuleSyntax`, `moduleDetection: "force"`,
  `noUnusedLocals/Parameters` (match `vacation-planner`).
- `typescript: ^7.0.2`; fold `tsconfig.node.json` into the root config.
- Enable `lint: { options: { typeAware: true, typeCheck: true } }` in `vite.config.ts` and add
  `"typecheck": "vp check --no-fmt --no-lint"`.
- Fix the 58 baseline errors. The Blob-in-loader errors disappear once loaders return store data.

### 10. Testing

`jsdom` + `fake-indexeddb`, same as `vacation-planner`; the runner is the one bundled with Vite+.
Every store module gets a test that runs against fake IndexedDB. Tests import from
`vite-plus/test`, and the `test` block lives in `vite.config.ts`. No Playwright during iteration
(per repo policy).

### 11. Cross-tab consistency

Each tab owns an in-memory store, but the persister writes whole content. A `MergeableStore` plus
`setMergeableContent` turns the write into a merge, and `cross-tab.ts` makes the other tab reload
when this one saves. Switch the user store only; the corpus never changes after seeding.

## Frozen contract notes

The store spine landed in `src/lib/db/` and is the only surface later tasks import:

- Corpus is a plain `Store` (write-once). The user store is a `MergeableStore`: the IndexedDB
  persister detects it and merges content by HLC, so two tabs converge instead of overwriting.
  Tabs announce saves over `BroadcastChannel` and reload on message, visibility and `pageshow`.
  Remote merges are guarded so they never rebroadcast.
- `ready` is a **function** that returns a promise, so it can restart after `dispose()`.
  Boot gate must `await ready()`.
- TinyBase **drops invalid cells instead of rejecting rows** (`setRow` never throws). Every writer
  validates before writing; tests assert cell absence, not row rejection.
- `LocalizedContent` now lives in `src/lib/quiz-types.ts`. The old
  `custom-questions-store.ts` keeps a structurally identical local copy until it is deleted.
- Exported names other tasks must reuse rather than redefine: `MediaStore`, `MediaRecord`,
  `SearchResult`, `LANGUAGES`, `Language`, `Verdict`, `QuestionContent`, `customContentRowId`,
  `mediaIdFromHash`, `corpusStore`, `userStore`, `ready`, `dispose`.

## Task list

Tasks are sized for one subagent each and own disjoint files. Anything that edits
`src/router.tsx`, `src/main.tsx`, or a shared UI component is coordinator-only in Wave 3, so no two
delegates ever touch the same file.

### Phase 1 — Foundation (sequential)

**W0-1a — Vite+ 1.8.0 upgrade** (M)
- Files: `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `AGENTS.md` (review only),
  plus whatever `vp fmt` touches.
- `vp migrate --no-interactive`, then `vp install`. Re-pin `vite-plus` and the `vite` alias to the
  1.8.0 pair, confirm `vp toolchain` shows core 8.3.8001 / Vitest 5.1.1 / Oxlint 1.94.0.
- Repair fallout: Oxlint rule names, `vite-plugin-pwa` under Rolldown, `staged` config key,
  `vp config` in `prepare`, `vp preview --host`.
- Acceptance: `vp check`, `vp build`, `vp dev` start; PWA service worker still generated with the
  full precache manifest; formatting churn committed on its own.
- Verification: `vp toolchain`, `vp check`, `vp test`, `vp build`, then a production preview load.

**W0-1b — App dependency upgrades** (M)
- Files: `package.json`, `pnpm-lock.yaml`, plus whatever breaks (icons, i18n init).
- `vp up` for the majors listed above; one commit for the mechanical bumps, then one commit per
  breakage group.
- `i18next` 27 + `react-i18next` 18: run once with `debug: true` in all four languages; confirm
  `fallbackLng: "ro"` and the language detector still behave, and that no empty translation now
  falls back to a key.
- `lucide-react` 1.x: let `vp check` list every missing export, replace with the current icon names.
- Acceptance: quiz flow, category browsing, custom-question authoring, language switch and offline
  start all work; no console errors from i18n.
- Verification: `vp check && vp test && vp build`, production preview with DevTools offline.

**W0-2 — TypeScript 7 and the typecheck gate** (M)
- Files: `tsconfig.json`, delete `tsconfig.node.json`, `vite.config.ts`, `package.json`, plus
  scattered error fixes.
- Remove `baseUrl`, relative `paths`, `target ES2022`, `lib ES2023`, `verbatimModuleSyntax`,
  `moduleDetection`, `noUnused*`; `typescript@^7.0.2`; enable `typeAware`/`typeCheck`; add the
  `typecheck` script; fix the 58 baseline errors.
- Acceptance: `vp check` type-checks and is green; `vp build` succeeds; `baseUrl` appears nowhere.
- Verification: `vp check && vp build`.

**W0-3 — Frozen contract and store spine** (M)
- Files (exclusive): `src/lib/db/schema.ts`, `src/lib/db/types.ts`, `src/lib/db/keys.ts`,
  `src/lib/db/store.ts`, `src/lib/db/persist.ts`, `src/lib/db/runtime.ts`,
  `src/lib/quiz-types.ts` (moved from `useCatego.tsx`, re-exported there for compatibility).
- Defines: table/value schemas, `corpusStore`/`userStore` accessors, `ready`, `dispose`, id
  builders (`contentRowId`, `mediaId`), and the frozen signatures every other task imports.
  `media.ts` interface is declared here as types, implemented by W1-2.
- Acceptance: stores boot on fake IndexedDB, schema rejects invalid rows, persistence survives a
  reopen, teardown is idempotent.
- Verification: `vp test src/lib/db`.

**W0-4 — Test harness** (S)
- Files: `vite.config.ts` (`test` block), `src/test/setup.ts`, `package.json`,
  `src/lib/progress-store.test.ts` (import from `vite-plus/test`).
- Acceptance: `vp test` runs, `fake-indexeddb` is wired, the existing progress test passes.
- Verification: `vp test`.

**Checkpoint 1:** `vp check && vp test && vp build` green on Vite+ 1.8.0 + TS 7.0.2; contract
reviewed; delegates unblocked.

### Phase 2 — Storage slices (parallel)

**W1-1 — Corpus ingest and search query** (M)
- Files (exclusive): `src/lib/db/corpus/seed.ts`, `src/lib/db/corpus/adapter.ts`,
  `src/lib/db/corpus/search-text.ts`, `src/lib/db/corpus/search.ts`, `src/lib/db/corpus/*.test.ts`.
- Reads `src/data/catego*.json`; maps to rows; normalizes search text; chunked seeding with
  progress; `datasetVersion` bump; `searchCorpus(query)` with diacritic folding and ranking.
- Acceptance: all 3,854 questions and 4 languages present after seed; seed is idempotent and
  re-runs only on version change; German query never returns a Romanian row; chunked seed can be
  measured and reported.
- Depends: W0-3. Verification: `vp test src/lib/db/corpus`.

**W1-2 — Media store and object URLs** (M)
- Files (exclusive): `src/lib/db/media.ts`, `src/hooks/use-media-url.ts`,
  `src/lib/db/media.test.ts`, `src/hooks/use-media-url.test.tsx`.
- SHA-256 ids, put/get/delete, dedupe, orphan sweep, `navigator.storage.persist()` on first upload,
  quota estimate, LRU of object URLs with revoke.
- Acceptance: identical blob stored twice yields one record; deleting a question's last reference
  sweeps its blob; object URLs are revoked when the component unmounts; fallback when
  `crypto.subtle` is unavailable.
- Depends: W0-3 (interface). Verification: `vp test src/lib/db/media src/hooks/use-media-url`.

**W1-3 — Progress slice** (M)
- Files (exclusive): `src/lib/db/progress.ts`, `src/lib/db/progress.test.ts`.
- Same exported names and semantics as today; rows, verdict replacement, category clear, all
  clear, stats from indexes/metrics.
- Acceptance: re-answering replaces the verdict; clearing one category leaves others untouched;
  stats match the old `categoryStats` for a fixed fixture; no array scans of the corpus.
- Depends: W0-3. Verification: `vp test src/lib/db/progress`.

**Checkpoint 2:** the three slices merge independently; `vp check && vp test` green; app still on
the old stores (nothing wired).

### Phase 3 — Authoring and migration (parallel)

**W2-1 — Custom questions CRUD** (M)
- Files (exclusive): `src/lib/db/custom-questions.ts`, `src/lib/db/custom-question-codec.ts`,
  `src/lib/db/custom-questions.test.ts`.
- CRUD across `customQuestions` + `customContent`; progress re-key on category change; adapter to
  `Category` for the quiz; keeps existing exported names.
- Acceptance: add/edit/delete survives a store reopen; four languages independent; category
  change re-keys progress; empty content rejected.
- Depends: W0-3, W1-2 (imports `putMedia`). Verification: `vp test src/lib/db/custom-questions`.

**W2-2 — Zip import/export** (M)
- Files (exclusive): `src/lib/db/zip.ts`, `src/lib/db/zip.test.ts`.
- Unchanged `first-principles-question-set` v1 format; images read/written through the media
  store; size and path guards preserved.
- Acceptance: export → wipe → import round-trips text and images with identical hashes; rejects
  malformed zips and oversized sets; progress survives a re-import.
- Depends: W2-1. Verification: `vp test src/lib/db/zip`.

**W2-3 — Legacy migration** (M)
- Files (exclusive): `src/lib/db/migrate-legacy.ts`, `src/lib/db/migrate-legacy.test.ts`.
- Reads the old localStorage keys and the old IDB record, including inline Blobs and `data:` URLs;
  writes user store + media; sets `legacyMigrationVersion`; leaves old data intact.
- Acceptance: fixture covering both legacy shapes migrates; second run is a no-op; corrupt data
  logs and continues; no legacy key is deleted.
- Depends: W0-3, W1-2. Verification: `vp test src/lib/db/migrate-legacy`.

**Checkpoint 3:** all domain modules done and tested; no UI edits yet.

### Phase 4 — Integration (sequential)

**W3-1 — Search route and UI** (M)
- Files: `src/components/search-panel.tsx`, `src/hooks/use-search.ts`, `src/router.tsx`,
  `src/components/app-sidebar-*.tsx`.
- Acceptance: query returns grouped results in the active language; empty and no-result states;
  result opens the set at that question; input debounced; keyboard accessible.

**W3-2 — Wire stores and remove the old layer** (M)
- Files: `src/main.tsx`, `src/router.tsx`, `src/components/test-view.tsx`,
  `src/pages/custom-questions.tsx`, `src/components/ui/{image,stored-image}.tsx`, deletes
  `src/lib/local-store.ts`, `src/hooks/useLocalState.tsx`, `src/lib/custom-questions-store.ts`,
  `src/hooks/use-stored-image.ts`, `src/lib/custom-question-adapter.ts`.
- Acceptance: boot gate renders after `ready`; quiz reads corpus store; custom questions and images
  use the media store; no stale imports; `AGENTS.md` TinyBase rule is finally accurate.

**W3-3 — Offline, quota and multi-tab verification** (S)
- Acceptance: production build works with DevTools offline on cold start, after seed, after adding
  a question with an image, and after reload; two tabs answer and edit without clobbering; a 50-image
  bulk import grows storage once, not twice.

## Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Seeding 4.8 MB blocks the first run | High | Chunked writes with yields; seed after first paint; visible progress; measured budget in W1-1 |
| Two-store split leaks into UI complexity | Med | Single `ready` and one hook module per domain; no component reads TinyBase directly |
| Multi-tab writes clobber | Med | Two-tab test in W3-3; fall back to `navigator.locks` single-writer if merge is unclean |
| Mobile storage quota exceeded by media | Med | Hash dedupe, orphan sweep, `storage.persist()`, quota readout |
| Legacy migration loses user questions | High | Transactional, versioned, old keys untouched, fixture tests, export available before migration |
| Delegates collide on shared files | High | Frozen contract + file ownership per task; router/main/UI only in Wave 3 |
| TS 7 breaks Vite+ or types | Low | TS work lands after the toolchain upgrade; one-file rollback of the tsconfig change |
| Vite 8 / Rolldown breaks `vite-plugin-pwa` or Tailwind plugin | High | Spike first in W0-1a (build a production bundle and load it offline); plugin peers already allow Vite 8, fall back to the last Vite+ 1.x that builds if it does not |
| Oxlint 1.88 → 1.94 renames rules in `oxlintrc.json` | Low | Run `vp lint`, remap to category names, keep warnings-only policy |
| Oxfmt 0.73 → 0.79 reformats the whole repo | Med | One dedicated formatting commit before feature work so delegate diffs stay small |
| `lucide-react` 0.x → 1.x drops icons | Med | `vp check` lists every missing export; substitutions are local |
| `i18next` 23 → 27 changes defaults | Low | No typed resources, explicit `fallbackLng`, no `compatibilityJSON`; smoke test all four languages with `debug: true` |

## Open questions

- Search scope: title/answer text only, or also category names and image-bearing questions?
- Should search results replace the `/sets` browsing flow or sit beside it as a route?
- Corpus seeding on every release: acceptable to show a one-off progress indicator, or should it
  run silently with the old language JSON as a fallback until seeded?

Decided: the toolchain and app dependencies ship in one PR, as ordered commits (toolchain pin →
format churn → app deps → TS 7), so a regression is still attributable by bisecting the branch.
