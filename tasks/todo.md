# TinyBase + TypeScript 7 — task list

Plan: `tasks/plan.md`. Branch `tinybase-state-layer`, worktree
`/home/alapet/worktrees/react-spa2023-tinybase`.

Owner keys: `coord` = coordinator session, one writer; `A`–`H` = one subagent per task.
A task owns the files it lists; nobody else edits them in that wave.

## Wave 0 — coordinator, sequential

- [ ] **W0-1a Vite+ 1.8.0 upgrade** — `coord` — M
  - [ ] `vp migrate --no-interactive` then `vp install`
  - [ ] re-pin `vite-plus@1.8.0` + `vite` alias to core 8.3.8001; drop the floating `@latest`
  - [ ] `vp toolchain`: core 8.3.8001 / vitest 5.1.1 / oxlint 1.94.0 / oxfmt 0.79.0
  - [ ] repair fallout: oxlint rule names, PWA + Rolldown build, `staged`, `vp config`, preview
  - [ ] commit formatting churn on its own
  - [ ] verify: `vp check && vp test && vp build`, production preview load

- [ ] **W0-1b App dependency upgrades** — `coord` — M
  - [ ] `vp up`: react 19.3, tanstack router 1.170, tailwind 4.3, radix 1.3,
        lucide-react 1.85, i18next 27 + react-i18next 18
  - [ ] i18n smoke: four languages with `debug: true`, detector and `fallbackLng: "ro"`
  - [ ] icon audit from `vp check` missing exports
  - [ ] verify: `vp check && vp test && vp build`, production preview offline

- [ ] **W0-2 TypeScript 7 + typecheck gate** — `coord` — M
  - [ ] remove `baseUrl`, relative `paths`, `target ES2022`, `lib ES2023`
  - [ ] `verbatimModuleSyntax`, `moduleDetection`, `noUnused*`; fold `tsconfig.node.json`
  - [ ] `typescript@^7.0.2`, `lint.options.typeAware/typeCheck`, `vp typecheck` script
  - [ ] fix the 58 baseline type errors
  - [ ] verify: `vp check && vp build`

- [ ] **W0-3 Frozen contract + store spine** — `coord` — M
  - [ ] `db/schema.ts` (corpus + user tables/values), `db/types.ts`, `db/keys.ts`
  - [ ] `db/store.ts`, `db/persist.ts` (two IDB persisters), `db/runtime.ts` (`ready`, `dispose`)
  - [ ] `lib/quiz-types.ts` moved out of `hooks/useCatego.tsx`, re-exported there
  - [ ] declare the media interface types (implementation lands in W1-2)
  - [ ] verify: `vp test src/lib/db`

- [ ] **W0-4 Test harness** — `coord` — S
  - [ ] `test` block in `vite.config.ts`, `src/test/setup.ts`, fake-indexeddb
  - [ ] switch the existing test to `import ... from "vite-plus/test"`
  - [ ] verify: `vp test`

**Checkpoint 0** — `vp check && vp test && vp build` green on Vite+ 1.8.0 + TS 7.0.2, contract
reviewed.

## Wave 1 — parallel

- [ ] **W1-1 Corpus ingest + search query** — `A` — M
  - owns `db/corpus/{seed,adapter,search-text,search}.ts` + tests
  - [ ] map 4 JSON files → 3,854 rows, per-language cells, normalized `search`
  - [ ] chunked seed (500 rows) with progress, `datasetVersion` bump
  - [ ] `searchCorpus(query)`: diacritic fold, rank, language-scoped
  - [ ] verify: `vp test src/lib/db/corpus`

- [ ] **W1-2 Media store + object URLs** — `B` — M
  - owns `db/media.ts`, `hooks/use-media-url.ts` + tests
  - [ ] sha-256 ids, put/get/delete, dedupe, orphan sweep
  - [ ] `storage.persist()` on first upload, quota estimate
  - [ ] `useMediaUrl` with LRU + revoke
  - [ ] verify: `vp test src/lib/db/media src/hooks/use-media-url`

- [ ] **W1-3 Progress slice** — `C` — M
  - owns `db/progress.ts` + test
  - [ ] rows keyed by question id, verdict replacement, category/all clear
  - [ ] stats from indexes/metrics; same numbers as old `categoryStats`
  - [ ] verify: `vp test src/lib/db/progress`

**Checkpoint 1** — slices merged, type-check and tests green, nothing wired.

## Wave 2 — parallel

- [ ] **W2-1 Custom questions CRUD** — `D` — M
  - owns `db/custom-questions.ts`, `db/custom-question-codec.ts` + test
  - [ ] CRUD across `customQuestions` + `customContent`
  - [ ] progress re-key on category change; `Category` adapter
  - [ ] verify: `vp test src/lib/db/custom-questions`

- [ ] **W2-2 Zip import/export** — `E` — M
  - owns `db/zip.ts` + test
  - [ ] v1 format round-trip, images via media store, existing guards
  - [ ] verify: `vp test src/lib/db/zip`

- [ ] **W2-3 Legacy migration** — `F` — M
  - owns `db/migrate-legacy.ts` + test
  - [ ] localStorage arrays, legacy JSON, old IDB record (Blob + `data:` forms)
  - [ ] idempotent, versioned, old keys untouched
  - [ ] verify: `vp test src/lib/db/migrate-legacy`

**Checkpoint 2** — domain modules complete and tested, UI untouched.

## Wave 3 — coordinator, sequential

- [ ] **W3-1 Search route + UI** — `coord` — M
  - `components/search-panel.tsx`, `hooks/use-search.ts`, `router.tsx`, sidebars
  - [ ] grouped results, empty/no-result states, opens the set at the question
  - [ ] verify: manual, plus `vp check`

- [ ] **W3-2 Wire stores, delete old layer** — `coord` — M
  - `main.tsx` boot gate; router loaders read the corpus store; media in custom questions
  - [ ] delete `lib/local-store.ts`, `hooks/useLocalState.tsx`,
        `lib/custom-questions-store.ts`, `hooks/use-stored-image.ts`,
        `lib/custom-question-adapter.ts`
  - [ ] update `AGENTS.md`
  - [ ] verify: `vp check && vp test && vp build`

- [ ] **W3-3 Offline / quota / multi-tab** — `coord` — S
  - [ ] cold start offline, seed offline, add question + image offline, reload offline
  - [ ] two tabs, no clobber
  - [ ] 50-image bulk import: one storage growth, not two

## Merged when

- [ ] `vp check`, `vp test`, `vp build` green on the branch
- [ ] production build works with the network disabled for the whole flow
- [ ] legacy data migrates with a real exported question set as fixture
- [ ] PR opened against `main`, 3 stacked PRs if the diff stays large
