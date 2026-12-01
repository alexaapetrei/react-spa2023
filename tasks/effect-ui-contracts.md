# Effect UI contracts

The public contracts M1 and M2 implement, plus the four APIs this pass proved against the
installed snapshots. Read with `tasks/effect-ui-migration.md`.

## What this pass proved

| Claim | Evidence |
| --- | --- |
| `@effect/vitest` runs under `vp test` in the same runner | Effect tests are collected and reported by `vp test`; suite is 19 files / 157 tests |
| An Effect UI Story test works without a host | `src/app/testing/story.test.ts` drives `update` and asserts the Model |
| A Play test works on `TestHost` | `src/app/testing/icon.test.ts` mounts a component and asserts SVG attributes through locators |
| A service resolves from a Layer | `src/app/testing/service.test.ts` uses effect 4 `Context.Service` |
| Route defaults fill in when params are omitted | `AppRoute.Categoria.href({ params: {} })` prints `/categoria/b/0` |
| The typed SVG wrapper renders real SVG | same Play test asserts `viewBox`, `stroke` and a `path d` |
| Snapshot packages build with the React app | `vp build` still emits both entries |

M1 closed the routing side: parameter defaults are print-side only, invalid categories and numbers
reach the page as typed cases, history and titles stay in sync, and a deep link renders on reload
once the app owns the entry. Still open: `Query` cache survival across navigation (M2) and the
DevTools MCP server.

## M2: the `UserData` service

One service, `services/user-data.ts`. It is the only module pages talk to for user data.

```text
UserData
  read                          stream                     emits
  progress                      Stream<QuizProgress>       current value, then each change
  customQuestions               Stream<readonly StoredCustomQuestion[]>
  mediaUrl(id)                  Stream<string | undefined> object URL for one media id
  write
  recordAnswer(input)           Effect<void>
  resetProgress(categoria)      Effect<void>
  saveCustomQuestion(draft)     Effect<StoredCustomQuestion>
  deleteCustomQuestion(id)      Effect<void>
  importSet(drafts)             Effect<number>
  exportSet()                   Effect<Blob>
```

Rules:

- **Initial state first.** Every read stream emits the current snapshot immediately on subscribe.
  TinyBase listeners do not replay, so subscribe the listener before reading the snapshot and drop
  a duplicate, or the first render races the write.
- **No lost updates.** A change that lands between the snapshot read and the listener attach must
  still arrive. Emit from a queue, not from a `Stream.fromEventListener` alone.
- **Scope owns the listener.** Removing the TinyBase listener happens when the subscription scope
  closes, including a component unmount mid-flight.
- **TinyBase stays the only source of truth.** The service reads and writes the existing store
  functions in `src/lib/db/**`; it holds no copy of the data.
- **No raw stores in pages.** Page components import the service, never `userStore()` or
  `corpusStore()`. A page that needs a new read gets a new stream on the service.

Component side, unchanged pattern:

```ts
subscriptions: () => [
  Subscription.make(
    "progress",
    Stream.fromEffect(UserData).pipe(
      Stream.flatMap((userData) => userData.progress),
      Stream.map((progress) => Message.ProgressChanged({ progress }))
    )
  )
]
```

A `Context.Service` class exposes only its key and Layer, so `UserData.progress` is not a static
value; go through the service with `Stream.fromEffect`. Two components reading progress both
subscribe; the service shares the underlying TinyBase listener.

**Model handlers replace, they do not merge.** A handler that returns `{ language }` drops every
other field of the Model. Use `$.evolve({ language })` whenever the Model holds more than one field.
This bit M3 in a real browser and it will bite every page that mixes route, language and progress
state in one Model.

## Corpus projection

One Query, `queries/LoadCategoria.ts`, keyed by language:

```text
LoadCategoria
  args      { language: Language }
  success   Catego
  staleTime infinite
```

- **Cache lives above the pages.** Provide the Query's Layer in the root component, not in a page.
  A Layer provided by a page is closed when that page unmounts, which would evict the 3,854-row
  projection on every navigation. M2 verifies this by navigating Sets -> category -> Sets and
  counting the Query's fetches.
- **Invalidate on corpus change**, not on mount. Language is a Query argument, so switching language
  reads a different key instead of clearing the cache.
- **Infinite stale time is not the guarantee.** It is accepted (`Duration.infinity`), and M2 proved
  a second consumer reuses the entry. But the Query cache also drops un-watched entries after a
  5-minute idle TTL, so a tab left open overnight re-projects once. Accepted for now; pass
  `Query.layer({ idleTimeToLive: Duration.infinity })` at the root if that ever shows up in a
  profile.
- The projection never enters a page's Model. Pages read `h.queries.categoria` and map the
  `AsyncResult`.
- Provide `Layer.merge(LoadCategoria.layer, Query.layer())` once at the root. Do not bake
  `Query.layer()` into `LoadCategoria.layer`: two separately built caches would never share.

## Routing

`src/app/routes.ts` exists and is owned by M1.

- URLs are unchanged: `/`, `/sets`, `/categoria/:categoria/:nr`, `/retake/:categoria/:nr`,
  `/intrebari`, `/search`. Bookmarks keep working.
- Both params default to `b` and `0` through `Schema.withDecodingDefaultKey`, so a link built
  without them prints `/categoria/b/0`. **The defaults are print-side only** (M1 verified): they do
  not make a path segment optional, so `/categoria` and `/categoria/a` hit the catch-all and render
  NotFound. That matches the React app, whose `$nr` segment is required.
- Params stay strings on the route. `parseQuestionLocation` normalizes at the boundary and returns
  one of three cases. The page owns how each is rendered, so the current behaviour survives instead
  of every bad URL becoming a 404:
  - `Question` — a valid category and a non-negative integer; the number is decoded with
    `Schema.Int` after `Schema.NumberFromString`.
  - `InvalidCategory` — unknown category key.
  - `InvalidNumber` — not numeric, fractional or negative.
- Out of range is not an error: `isPastLastQuestion(nr, total)` keeps the current behaviour, where
  a number at or past the list length shows the finished screen.

## Icons

`src/app/ui/icon.ts`, owned by M4 after this pass.

```text
Icon(h, { icon, class, strokeWidth, label })
```

- `icon` is a `LucideIconData` from `@lucide/icons`. Never `lucide-react`, never raw SVG strings.
- `label` sets `role="img"` and `aria-label`; without it the icon is `aria-hidden`.
- Supported node tags: `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`. Across
  all 2,170 installed icons there are zero `g` nodes, so the renderer stays non-recursive. Add a tag
  only with icon data that needs it.

## Testing

- Pure logic: `vite-plus/test`, as the existing `src/lib` tests do.
- Effect and component tests: `@effect/vitest`, which runs in the same `vp test` process.
- Story test needs no Layer. Play test needs `it.layer(TestHost.layer(), { buildPerTest: true })`.
- Assertions go through `HtmlLocator` and `Locator`, not `document`: `TestHost` builds an in-memory
  tree, so `document.querySelector` finds nothing.

## Layer wiring

`Layer.provide([A, layerThatNeedsA])` does not work: the array is provided as a unit, so the second
layer cannot see the first. Provide services into the layers that need them and merge the results:

```text
Layer.mergeAll(
  I18n.layer,
  ThemeService.layer,
  UserData.layer,
  LoadCategoria.layer.pipe(Layer.provide(Query.layer()))
)
```

`main.ts` provides all four; M5 owns that wiring now that M1 is closed.

## File ownership

| Area | Owner | May edit |
| --- | --- | --- |
| `src/app/main.ts` | M5, after M1 closed | M5 only |
| `src/app/App.ts`, `src/app/routes.ts`, `src/app/services/boot.ts` | M1 (closed) | M5 for titles only |
| `src/app/services/user-data.ts`, `src/app/queries/**` | M2 | only M2 |
| `src/app/services/i18n.ts`, `src/app/services/theme.ts` | M3 (closed) | M5 for wiring only |
| `src/app/ui/**` except `icon.ts` | M4 (closed) | M5 for new parts only |
| `src/app/ui/icon.ts` | M4 | M4; M1/M2 never |
| `src/app/components/**` | M5 | only M5 |
| `src/app/pages/<own route>/**` | M6-M11 | their own folder |
| `src/lib/**` | unchanged | nobody without coordinator approval |

`routes.ts` is read-only for everyone but M1. A page that needs a route change asks M1.

## Language and theme keys

Both are read by the React app today, so the services must not invent new ones.

| Setting | Key | Values |
| --- | --- | --- |
| Language | `i18nLanguage` | `ro`, `en`, `de`, `hu`; fallback `ro` |
| Theme | `theme` | `light`, `dark`, `system` |

The theme is applied twice on purpose: a synchronous inline script in `effect.html` before the module
loads (no flash), and `ThemeService` when its layer builds (so the service and the DOM agree).

## M9 split

| ID | Task | Files | Depends on |
| --- | --- | --- | --- |
| M9a | Question list | `src/app/pages/custom-questions/QuestionList.ts` | M2, M4 |
| M9b | Question form | `src/app/pages/custom-questions/QuestionForm.ts` | M2, M4 |

Shared validation and draft conversion stay in `src/lib/db/custom-question-codec.ts`, already
tested. M9a and M9b own separate files; the page that composes them is M9c and is owned by
whichever of the two lands second.
