# Effect UI follow-ups

Four read-only audits of the finished migration. Ordered by what is wrong today, then what is
cheap, then what is structural.

Rules for every task: work in `/home/alapet/worktrees/react-spa2023-tinybase` on
`tinybase-state-layer`. No source comments. Named exports. Gate with `pnpm exec ultracite check`,
`vp check --no-fmt --no-lint`, `vp test run`, `vp build`. Do not commit.

## Wave 1 — defects (parallel, disjoint files)

### W1 Drawer and history restore

Files: `src/app/components/AppShell.ts`, `src/app/components/swipe.ts`, `swipe.test.ts`,
`AppShell.play.test.ts`, `src/app/queries/LoadCategoria.ts`, `LoadCategoria.test.ts`.

1. `drawerProgressOf` returns the target progress while settling, so the dim overlay's opacity
   jumps to 1 or 0 while only `translate` interpolates. Track the live offset for the overlay.
2. The drawer has no `restore`, so Back reopens a half-swiped drawer and re-locks the page. Add
   `restore` that returns the Model with `drag: null`, `swipe: null`, drawers closed.
3. `LoadCategoria` has no `restore: false`, so every push encodes the whole corpus projection into
   `history.state` (Safari throws on large state). Add it. Do the same for `SearchQuestions`.
4. `swipe.test.ts` asserts `swipeProgress` and `swipeCommits`, which nothing imports, while
   `velocityOver` and `rubberBand` are untested. Move the commit decision into `swipe.ts` as one
   pure function used by `EndedSwipe`, and test it plus `velocityOver` over fixed samples.

### W2 Form accessibility

Files: `src/app/pages/custom-questions/QuestionForm.ts`, `QuestionForm.test.ts`,
`src/app/ui/select.ts` if a trigger option is needed.

1. Labels are not associated: bare `Label(h)` with duplicate `aria-label` on the control, no
   `for`, no `aria-describedby`, no `aria-invalid`. Use `Form`/`Field`/`Fieldset` from
   `@effect/ui-kit` so the failure focuses the invalid control.
2. `LanguageTabs` is `role="tablist"` with no tabpanel, no `aria-controls`, no roving tab stop. It
   switches one textarea's language. Replace with the kit's `ToggleGroup`.
3. Keep validation in `custom-question-codec`; feed its outcome in as the field's error.

### W3 Hygiene and dead code

Files: `package.json`, `vite.config.ts`, `src/app/ui/**` (deletions), `src/app/components/SettingsPanel.ts`,
`src/app/ui/overlays.test.ts`, `src/lib/db/migrate-legacy.ts` (one line), `src/test/setup.ts`.

1. Add `test` and `test:watch` scripts (`vp test run`, `vp test`).
2. `woff2` is missing from the PWA `globPatterns`, so offline falls back to a system font.
3. `migrate-legacy.ts` opens `urssur-custom-questions` unconditionally, creating an empty database
   on every fresh install; only open it when the legacy keys exist.
4. Delete the unreferenced wrappers: `breadcrumb`, `collapsible`, `menu`, `scroll-area`, `tooltip`,
   `dialog`, `SettingsPanel`, and `overlays.test.ts` (they test only those). Verify each with grep
   before deleting.
5. Move the shared test resets (`localStorage.clear`, `navigator.vibrate`) into `src/test/setup.ts`
   where safe.

### W4 Head and URL state

Files: `src/app/App.ts`, `src/app/routes.ts`, `src/app/routes.test.ts`, `index.html`,
`src/app/pages/search/SearchPage.ts`, `SearchPage.play.test.ts`, `SearchPage.stories?` none.

1. `<html lang>` is hardcoded `en` for a four-language app. Set it from the app's language.
2. `theme-color` is fixed; set it from the resolved theme, and restore the pre-paint theme script
   that was lost with `effect.html` so dark mode does not flash.
3. Titles are the same string for every question. Put the per-question title on the page.
4. Search text lives only in the Model. Add `search: { q: Schema.optional(Schema.String) }` to the
   Search route and write it with `Router.patchSearch` as the user types.

## Wave 2 — cheap wins

- DevTools MCP: `DevToolsVite.plugin` in `vite.config.ts`, drop the manual `DevTools.layer`.
- `Router.prefetch` for the category route so tapping a card stops showing "Loading…".
- One `StoredMediaImage` component replacing the three copies in `TestView`, `QuestionList`,
  `QuestionForm`.
- Route params decode at the boundary: `Schema.Literal(...CATEGORY_IDS)` and a non-negative int.

## Wave 3 — structural

- TinyBase tables as `Query.StreamService`; delete `storeStream`, the dead listener loops, and the
  copy-into-Model subscriptions in four components.
- `UserStore` as a `Context.Service`; remove every `= userStore()` default so media cannot land in
  the global store while progress lands in the injected one.
- Store runtime as `Layer.scoped`; boot ordering becomes a compile error instead of `Layer.mergeAll`.
- Merge `QuizPage` and `RetakePage` into one component with a `kind` prop and a shared command.
- `AlertDialog` for the four hand-rolled confirmation dialogs.
- `Story.check` / `Story.explore` over the drawer machine, plus one Play test on the overlay opacity.

## Deploy path (schedule deliberately)

`skipWaiting` with no handshake, the service worker registered twice, and no `vite:preloadError`
handler: after a deploy an open tab can import a purged chunk and show the error card.

## Not doing

Language or drawer state in the URL. Canonical/JSON-LD. SSR.
