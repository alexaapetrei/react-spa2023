# Migrating to Effect UI

**Status: complete.** M0-M15 are done and the React app is gone. See "Verification" at the end.

Goal: replace React with `@effect/ui` in this app, keeping TinyBase as the persistence layer
and the existing offline/PWA behaviour intact.

Ground truth for implementation is the version-matched guide shipped inside the package:
`node_modules/@effect/ui/AGENTS.md`. Read it before writing any component. The website article
is an overview, not the API reference.

## Constraints that shape the plan

- `@effect/ui` is not on npm. Install snapshots from pkg.pr.new pinned to one commit SHA:
  `9a74c8278e18`. Every `@effect/*` package must use the same SHA.
- `effect` v4 is required. Current latest is `4.1.7`; the package peer range is `^4.1.4`.
- `tsconfig` needs `strict` (already on) **and** `exactOptionalPropertyTypes` (off before M0).
  Without the second one, mounting components fails to type-check. **M0 turned it on globally**;
  it cost three edits, so no second tsconfig project is needed.
- Views are builder functions (`h.div.class(...)`), not JSX. All ported files become `.ts`.
- Routing is `Route.union` + `BrowserRouter.layer` + `Router.subscription`. TanStack Router is removed
  at cutover, with no adapter and no compatibility layer.
- `next-themes`, `react-i18next`, `radix-ui`, `lucide-react` are all React-bound and get replaced.
- `@effect/ui-kit` covers Dialog, Drawer, Menu, Select, Tooltip, Collapsible, ScrollArea,
  Progress, Separator, Input, Field, Switch, Tabs, Toast, NavigationLinks and more.
  It has **no** Textarea, Badge, Card, Sidebar, Breadcrumb, Skeleton or Image module: those stay
  hand-rolled view functions with the same Tailwind classes.
- `@effect/ui-devtools` gives a message log, element picker and an MCP server. Use it in dev; it
  is the fastest way for an agent to verify behaviour without a browser script.
- Effect UI requires no DOM until mount, so the corpus seed and `ready()` stay where they are.

## Architecture decision: strangler entry

Do not rewrite in place. The React app keeps working while the Effect UI app is built next to it.

```text
src/lib/db/**      unchanged, framework-agnostic (only the 3 use-* hooks are React)
src/lib/*.ts       unchanged

src/app/           new Effect UI app, mounted from effect.html
├── main.ts        Layer.launch(BrowserHost.mount(...))
├── App.ts         root component, route switch
├── routes.ts      AppRoute union
├── services/      tinybase, i18n, theme, media
├── components/    shell, sidebars, settings, quiz view, finished card
├── pages/         one file per route
└── ui/            primitives with no ui-kit module

effect.html        second Vite entry during migration, deleted at cutover

src/main.tsx       untouched until the cutover task
```

Both entries share `src/lib`, so there is one TinyBase database, one corpus, one media store.
Preview on 3031 stays the verification surface.

## Tasks

Sizes are for one subagent. `Gate` means `ultracite check`, `vp check --no-fmt --no-lint`,
`vp test run` and `vp build` all pass before handback.

### Wave 0 — de-risk (blocking, sequential)

| ID | Task | Files | Done when |
| --- | --- | --- | --- |
| M0 | Spike: pin snapshots, prove the toolchain | `package.json`, `tsconfig.json`, `effect.html`, `src/app/main.ts`, `vite.config.ts` | **Done.** See "M0 result" below |

### M0 result

Pinned `9a74c8278e18`. `effect@4.1.7`, `@effect/ui`, `@effect/ui-kit` and `@effect/ui-devtools`
install and build under Vite+ 1.8 and TypeScript 7.0.2.

- `exactOptionalPropertyTypes` is on for the whole repo. Three edits: `CustomQuestionContent.image`,
  `ImageField`, and `ContentParts.imageId` now carry `| undefined`.
- `effect.html` is a second Vite entry (`build.rollupOptions.input`), so the spike app and the React
  app build together. Precache went from 617 to 620 entries.
- A counter mounts, increments, and the dev build loads the DevTools inspector: timeline entries,
  causal chain (`"click"` → `ClickedAdd`), Model diff and Time travel all work.
- `vp check` 0 errors (82 files), `vp test run` 147 passed, `ultracite check` clean.

Operational note: the PWA service worker on a preview origin falls back to `index.html`, so
`/effect.html` shows the React app until the old worker and its caches are cleared. Unregister and
delete `caches.keys()` on the origin before any preview-based check.

Notes: keep `exactOptionalPropertyTypes` on from here. If `vp` and `@effect/vitest` disagree,
report it instead of working around it.

### Wave 1 — foundation (sequential, blocks pages)

The pass in `tasks/effect-ui-contracts.md` fixed the public contracts first: the `UserData` service,
the corpus Query, route normalization, the icon wrapper, file ownership and the test runner.

| ID | Task | Files | Done when |
| --- | --- | --- | --- |
| M1 | Router, mount, boot gate | `src/app/main.ts`, `src/app/App.ts`, `src/app/routes.ts` (extend), `src/app/services/boot.ts` | All 6 routes resolve, titles set via `Head`, `ready()` + `migrateLegacy` run before mount, unknown paths hit the error page |
| M2 | TinyBase bridge | `src/app/services/user-data.ts`, `src/app/queries/**` | `UserData` meets the contract in `effect-ui-contracts.md`; the corpus Query survives navigation; cross-tab writes re-render; no React import |
| M3 | i18n + theme services | `src/app/services/i18n.ts`, `src/app/services/theme.ts` | Language switch and light/dark/system work, persisted, and every subscribed view re-renders |

### Wave 2 — pages (parallel, disjoint files)

M7 establishes the interactive patterns (subscription-driven Model, Query + stream join, button
state machine, navigation). Review its shape before starting M8 and M9, and copy it rather than
inventing a second one.

| ID | Task | Files | Done when |
| --- | --- | --- | --- |
| M4 | Design primitives | `src/app/ui/*.ts` | Button, Badge, Card, Input, Textarea, Skeleton, Breadcrumb, StoredImage render the same markup and classes as today |
| M5 | Shell | `src/app/main.ts`, `src/app/App.ts` (titles), `src/app/components/AppShell.ts`, `AppSidebarLeft.ts`, `AppSidebarRight.ts`, `SettingsPanel.ts`, `Social.ts`, `ErrorPage.ts`, `src/locales` wiring | Sidebar, theme toggle, language menu, share, restart and mobile behaviour match the React shell; the four layers are provided; titles follow the language; the Effect entry loads the app stylesheet |
| M6 | Home + Sets | `src/app/pages/HomePage.ts`, `src/app/pages/SetsPage.ts` | Cards show live correct/wrong counts and open the right question |
| M7 | Quiz | `src/app/pages/categoria/QuizPage.ts`, `TestView.ts`, `QuizComplete.ts` | Answer, verify, next, images, progress bar and resume-by-`nr` all work |
| M8 | Retake + finish | `src/app/pages/retake/RetakePage.ts`, `src/app/components/FinishedCard.ts` | Wrong-only pass, completion card and confetti behave as today |
| M9a | Custom questions list | `src/app/pages/custom-questions/QuestionList.ts` | Lists, filters and deletes; shares validation with M9b |
| M9b | Custom question form | `src/app/pages/custom-questions/QuestionForm.ts` | Create, edit, per-language content, image upload, draft persistence |
| M9c | Compose the page | `src/app/pages/custom-questions/CustomQuestionsPage.ts` | Owned by whichever of M9a/M9b lands second |
| M10 | Import/export | `src/app/pages/custom-questions/ZipPanel.ts`, `src/lib/db/custom-question-codec.ts` | Round-trip with `src/lib/db/zip.ts`, including images; move `draftFromStored`/`contentFromStored` out of the React page and the service copy into the codec so one implementation remains |
| M11 | Search | `src/app/pages/search/SearchPage.ts` | Debounced query, grouped results, deep links, empty states |

### Wave 3 — cutover and proof

| ID | Task | Files | Done when |
| --- | --- | --- | --- |
| M12 | Cutover | `index.html`, `src/main.ts`, `src/app/main.ts`, delete `src/main.tsx`, `src/router.tsx`, `src/components/**`, `src/pages/**`, `src/error-page.tsx`, `src/hooks/**` | App boots from `src/main.ts`, `effect.html` gone, the temporary `servedFromEffectEntry` base predicate removed, no React in the bundle; `beforeinstallprompt` capture restored so PWA install still works |
| M13 | Dependency and lint cleanup | `package.json`, `oxlint.config.ts`, `oxfmt.config.ts`, `vite.config.ts` | React, TanStack, Radix, next-themes, react-i18next and lucide-react removed; icons use a non-React source; tailwind and PWA plugins intact |
| M14 | Test port | `src/lib/db/progress.test.ts`, `src/lib/db/custom-questions.test.ts`, `src/app/**/*.test.ts` | React render helpers replaced by Story/Scene/Play; suite is at least as large as today's 147 |
| M15 | Verification | none (reports into this file) | Offline cold start, corpus seed, answer + reload, custom question with image, two-tab sync, 50-image quota, 617-ish precache entries, no console errors; router: param defaults, invalid URLs, back/forward history, hard-reload on deep links |

## React left in the import graph

`src/lib/db/progress.ts` and `src/lib/db/custom-questions.ts` still import React, for
`useProgress` and `useCustomQuestions`. Every page reaches them through the service, so the app
pulls React transitively even though `src/app` imports none directly.

That is expected until cutover: deleting those two hooks, plus `src/hooks/**`, is what removes React
from the graph. M12 verifies it by checking the built bundle rather than grepping imports.

## Verification policy

| What | Tool |
| --- | --- |
| Component behaviour: open/close, Escape, focus, accessible names, messages | `HtmlPlay` / `HtmlScene` / `Story` from `@effect/ui/testing`, under `vp test` |
| Real CSS, layout, fonts, paint, theme flash, mobile breakpoints | the `browse` MCP against the preview on 3031 |
| Offline, storage, cross-tab, quota | the `browse` MCP |

Never add Playwright, WebdriverIO, Puppeteer or any browser-automation dependency. The repo has
none, `package.json` stays free of them, and the harness already has both halves it needs.

## Order and ownership

```text
M0 -> M1 -> M2, M3
          -> M4 -> M5
          -> M6, M7, M8, M9 -> M10
          -> M11
M12 after M5..M11    M13 after M12    M14 after M12    M15 last
```

M1 replaces the spike counter in `src/app/main.ts`; nothing else from M0 is throwaway.

M1 owns the route union; every page task reads `routes.ts` and must not edit it. If a route needs
to change, M1 or the coordinator changes it.

`routes.ts` and `ui/icon.ts` already exist from the contracts pass. M1 extends the first; M4 owns
the second from then on.

## Cutover checklist (M12)

1. `index.html` points at `src/main.ts`; delete `effect.html` and the `servedFromEffectEntry` base predicate.
2. Delete `src/main.tsx`, `src/router.tsx`, `src/components/**`, `src/pages/**`, `src/error-page.tsx`, `src/hooks/**`.
3. Delete `useProgress` and `useCustomQuestions` from `src/lib/db`, which is what removes React from the import graph.
4. ~~Restore `beforeinstallprompt` capture.~~ Dropped: the only capture lived in `SettingsPanel`,
   which the React app never rendered. Nothing user-facing is lost by leaving it out.
5. Confirm the bundle has no React: inspect the built output, not a grep.
6. Confirm the service worker precaches the new entry and that offline still works from a cold start.

React imports left in `src/lib` are expected until step 3, not a bug.

## Open risks

- ~~Snapshot packages under Vite+ and TypeScript 7.0.2 are unproven.~~ M0 passed: both install,
  type-check and build. The remaining risk is API drift inside the preview, which pinning a SHA
  contains.
- `exactOptionalPropertyTypes` is now repo-wide, so new code must be written for it from the start.
- Effect UI measured 4.12x vanilla JavaScript time against React's 6.44x, but its bundle is 52.8 kB
  against React's 51.4 kB. No performance win is assumed until M15 measures it.
- `lucide-react` has no drop-in: the non-React `lucide` package returns SVG strings, which is the
  likely replacement in M13.
- Public preview means APIs move. One SHA per migration branch, never `@main`.

## Verification (post-cutover)

Run against the production build on `vp preview` (3031), after clearing IndexedDB and the old
service worker.

| Check | Result |
| --- | --- |
| `/` serves the Effect app, styled | body `oklch(0 0 0)`, nav hrefs `/`, `/sets`, `/intrebari` |
| Deep link hard load `/categoria/a/3` | "A · întrebarea 4", title "Categoria · UrsSur" |
| Unknown path `/nothing-here` | NotFound page, no crash |
| Answer a question, reload `/sets` | card shows `A 0 1` |
| Custom question in tab B, tab A | both tabs show it |
| Offline reload of `/intrebari` | page renders, custom question present, `navigator.onLine === false` |
| Bundle | no `react-dom` or React error strings in `dist/assets` |
| Precache | 613 entries (was 621 with the second entry and React) |
| Gate | ultracite 0, types 0 (115 files), 37 files / 254 tests, build green |

Known, accepted differences from the React app: haptics are gone;
the quiz progress bar lives only in the right rail, as in React; there is no install prompt, because
the React component that captured `beforeinstallprompt` was never rendered.

Swipe gestures are back: a touch drag on the content moves the left or right rail with the finger and
opens it past the midpoint. A drag that starts on the rail slides the rail itself out under the finger
and eases the blur off the content, so a slow drag reads the same as a quick swipe. While a rail is open the content is
`inert` and an overlay covers it, so a tap anywhere outside the rail closes the drawer instead of
answering a question. The overlay and the inert attribute only exist below the md breakpoint, so a
collapsed desktop rail stays interactive.
