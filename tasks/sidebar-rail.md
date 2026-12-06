# Sidebar rail and section panel

Locked specification for the sidebar rebuild. Every slice works from this file. Do not reinterpret it; if something is missing, stop and report instead of inventing an interface.

## Completion

The shell renders the desktop rail and panel, with the mobile drawer hidden at `md`.
The shared pointer and focus region spans the rail and panel. Leaving it dismisses
an unpinned preview; keyboard focus within it keeps the preview reachable. Escape
closes a preview. Outside presses close the preview without intercepting the
target control.

The rail highlights the current route. Its expanded state identifies the section
shown in the panel. Selecting a rail link navigates and pins the panel; pinning a
hovered section retains that section. At 768–1199 px the panel previews as an
overlay without changing the saved pin preference. At 1200 px and up it toggles
the inline panel. Resizing a pinned panel below 1200 px switches it to a
dismissible preview. Mobile retains its 288 px drawer and existing gesture model.

The shell has no top bar. Pages fill the frame from the top edge, and the sidebar
is the only navigation. On a question route a single fixed, transparent icon at
the top right opens the progress rail; it is the only shell control left on that
page. On mobile, with no drawer or dialog open, a touch drag on the main content
reveals the drawers: right for the left drawer, left for the progress rail. The
drag may start on any control, link or field. Only an open dialog, modal or
question sheet blocks it, because the swipe belongs to that overlay.

Verification for this task is `vp check` only, per the user's instruction. Runtime,
build and test-suite checks remain for the later PR gate.

## Goal

Desktop gains a two-level sidebar: a 60 px icon rail and a 355 px panel that shows the contents of the selected section. The panel previews on hover and pins on click. Mobile keeps the existing swipe drawer and its gesture model, unchanged.

## Locked decisions

1. The panel shows per-section lists, not one shared list.
2. The pinned state persists across reloads.
3. On a question route, the question card adapts to its own width through a container query instead of the progress rail being forced closed. This keeps the progress trigger honest and is why `TestView.ts` uses `@xl/card:` variants.
4. Mobile drawer contents change to a section switch plus the same section lists. Its geometry, swipe handling, overlay, parallax and settle animation do not change.
5. The rail never renders below 48 rem. The panel never renders as a preview below 48 rem.

## Non-negotiable behaviour

These are already working and must keep working without edits to their logic:

- Swipe right on the page reveals the left drawer, swipe left reveals the right progress rail on question routes.
- The page translates by `--drawer-x`, the panels by 30 percent of it, defined in `src/index.css` under `@media (width < 48rem)`.
- `MOBILE_PANEL_REM = 18` in `src/app/components/swipe.ts` matches `w-72` and `left-72` / `right-72`. Never change any of these three together; mobile stays 288 px.
- Rubber band, commit threshold, velocity settle, haptics, scroll lock, `inert` on the page while a drawer is open.
- `data-drawer-at-rest` on the page so fixed elements anchor to the viewport.

## Geometry

| Element | Mobile | Desktop (48 rem and up) |
| --- | --- | --- |
| Page | translated by `--drawer-x` | static |
| Rail | not rendered | 60 px, full height, sticky |
| Panel | 288 px drawer, `fixed`, existing parallax | 355 px |
| Panel preview | n/a | `absolute`, starts at 60 px from the left, overlays the page, page does not move |
| Panel pinned | n/a | `sticky` flex sibling, page reflows |
| Progress rail | 288 px drawer | 320 px, unchanged |
| Panel pin threshold | n/a | inline only at 1200 px and up |

Preview and pinned must be the same element with different positioning classes. Give it `data-mode="preview"` or `data-mode="pinned"` so tests and CSS can target it.

## Content model

The three sections, in rail order:

- `home`: a continue card (last answered set, or a start link when there is no progress), overall answered and accuracy, and the sidebar utilities as a footer: language, theme, share and reset. The utilities render only here; the rail carries none.
- `sets`: every set with its label and answered out of total, as a list of links to `/categoria/<id>/<answered>`. The last opened set is marked: the row takes `data-active="true"`, `aria-current="true"` and the same `bg-sidebar-active` fill as the active rail section. The mark comes from the `lastCategoria` value in the user store, written when a category is opened, so it survives a reload and stays on after you leave the set. Only this list marks a row; the category manager keeps its own URL-driven selection.
- `questions`: the category manager. Every category with its saved question count, a New category action, rename and delete for custom categories, and hide and restore for built-in ones. A built-in row shows an eye-off action that hides it at once, with no confirmation; the hidden category moves to the Removed categories list, where Restore undoes it. Selecting a row pushes `/intrebari?category=<id>`, from any page, so it opens the question editor rather than staying on the quiz. Only this list marks a row; the sets list carries the last-opened mark.

Rows are 44 px minimum. Two lines maximum: label, then meta. No nested buttons inside a row link.

## Component contracts

Import order and naming follow the existing files. All components are plain functions returning an element builder, or `Html.component` where the file says so.

### `src/app/components/sidebar/AppSidebarSections.ts`

```ts
export const RAIL_SECTIONS = ["home", "sets", "questions"] as const;
export type RailSection = (typeof RAIL_SECTIONS)[number];

export interface SetRow {
  readonly id: string;
  readonly label: string;
  readonly total: number;
  readonly answered: number;
}

export const setsRows: (options: {
  readonly categories: readonly StoredCategory[];
  readonly customCounts: readonly { readonly id: string; readonly count: number }[];
  readonly progress: QuizProgress;
  readonly language: Language;
}) => readonly SetRow[];

export const HomeSection: <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly language: Language;
    readonly answered: number;
    readonly total: number;
    readonly accuracy: number;
    readonly continueHref: string;
    readonly continueLabel: string;
  }
) => Html.Element<Msg>;

export const SetsSection: <Msg>(
  h: Html.H<Msg>,
  options: { readonly language: Language; readonly rows: readonly SetRow[] }
) => Html.Element<Msg>;

```

Section helpers return `Html.Element<Msg, never, Html.EventsOf<"section">,
HTMLElement, "section">`. Do not use `ReturnType<Html.H<Msg>["section"]>`: the
callable builder is generic, so that annotation widens requirements to `unknown`.

Reuse `corpusQuestionCount` from `src/app/pages/custom-questions/counts.ts` and `categoryStats` from `src/lib/db/progress.ts`. Do not reimplement counting.

The `questions` section is not a section helper. Both hosts render `CategoryPanel` from `src/app/pages/custom-questions/CategoryPanel.ts` with `variant: "rail"` and `heading: false`, and forward `Selected` as category navigation. `CategoryPanel` owns its own queries, its editor, and its dialogs, so the sidebar does not duplicate any of that. The page no longer renders a category rail, and the mobile category sheet and its header trigger are gone.

### `src/app/ui/tooltip.ts`

```ts
export interface TooltipOptions {
  readonly label: string;
  readonly side?: "right" | "bottom" | undefined;
  readonly class?: string | undefined;
}

export const Tooltip: <Msg>(h: Html.H<Msg>, options: TooltipOptions) => Html.Element<Msg>;
```

Usage is `Tooltip(h, { label }).children(anchor)`. It renders a relative inline-flex wrapper with `data-slot="tooltip"`, an absolutely positioned label with `aria-hidden="true"`, visible on `group-hover/tooltip` and `group-focus-within/tooltip`, `pointer-events-none`, and hidden while `prefers-reduced-motion` disables the fade. The wrapper must not change the anchor's hit area.

### `src/app/components/SidebarUtilities.ts`

```ts
export const SidebarUtilitiesMessage = UiSchema.TaggedEnum({
  PickedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  OpenedShare: {},
  ClosedShare: {},
});

export const SidebarUtilities = Html.component({
  name: "SidebarUtilities",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    resolvedTheme: Schema.Literals(["light", "dark"]),
    compact: Schema.Boolean,
  }),
  model: Schema.Struct({ shareOpen: Schema.Boolean }),
  message: SidebarUtilitiesMessage,
  events: UiSchema.TaggedEnum({
    RequestedLanguage: { language: Schema.Literals(LANGUAGES) },
    RequestedTheme: { theme: Schema.Literals(THEMES) },
    DismissedNavigation: {},
  }),
});
```

This is a move, not a redesign. `compact` is the current collapsed treatment: icon-only, no labels, tooltips. Both the mobile drawer and the rail embed it. The drawer embeds it with `compact: false`, the rail with `compact: true`.

### `src/app/components/AppSidebarRail.ts`

```ts
props: Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  resolvedTheme: Schema.Literals(["light", "dark"]),
  section: Schema.Literals(RAIL_SECTIONS),
  previewing: Schema.Boolean,
  previewSection: Schema.Literals(RAIL_SECTIONS),
});

message and events: TaggedEnum with
  HoveredSection: { section: Schema.Literals(RAIL_SECTIONS) }
  FocusedSection: { section: Schema.Literals(RAIL_SECTIONS) }
  SelectedSection: { section: Schema.Literals(RAIL_SECTIONS) }
```

Renders the logo mark, then the three section links with `Icon` and `Tooltip`, an active indicator for `section`, `aria-expanded` set from `previewing`, and `SidebarUtilities` with `compact: true` at the bottom. Root classes start with `hidden md:flex`, plus `w-[60px] shrink-0 flex-col sticky top-0 h-svh border-r`. Attribute `data-slot="sidebar-rail"`.

Each section is an `<a>` with `href` to `AppRoute.Home`, `AppRoute.Sets` or `AppRoute.CustomQuestions`, `aria-controls="sidebar-panel"`, `aria-expanded` from `previewing`, `data-section="<id>"`, and a 44 px hit area. Pointer enter and keyboard focus emit `HoveredSection` and `FocusedSection`; click emits `SelectedSection`. The rail never closes the panel itself: the parent owns the pointer region, so there is no `LeftRail` event.

The panel header owns the pin control, so the rail has no pin button.
The rail also forwards `RequestedLanguage`, `RequestedTheme`, and
`DismissedNavigation` from its shared utilities. `previewSection` controls which
link reports `aria-expanded`; `section` controls the current-route indicator.

### `src/app/components/AppSidebarPanel.ts`

```ts
props: Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  section: Schema.Literals(RAIL_SECTIONS),
  mode: Schema.Literals(["preview", "pinned"]),
  canPin: Schema.Boolean,
  activeCategory: Schema.optional(Schema.String),
});

events: TaggedEnum with
  RequestedTogglePin: {}
  HoveredPanel: {}
  LeftPanel: {}
  PressedPanel: { pointerId: Schema.Number, x: Schema.Number, y: Schema.Number }

queries: categories, customQuestions, progress, categoryCounts
```

Renders a header with the section title and, when `canPin`, a pin button whose label is `nav.pinPanel` or `nav.unpinPanel`. The body scrolls and renders `HomeSection`, `SetsSection` or the category manager with `heading: false`, because the header already names the section. On the home section the panel adds the utilities footer below the body. Attributes: `data-slot="sidebar-panel"`, `data-mode`, `id="sidebar-panel"`, `aria-label` from `nav.panelLabel`.

Width is `w-[355px]` in both modes. Positioning comes from the mode prop, not from CSS: preview is `absolute top-0 left-[60px] z-40 h-svh rounded-r-xl border shadow-2xl`, pinned is `sticky top-0 z-auto h-svh`. Both start with `hidden md:flex`.

`mode` is `pinned` only when the caller is at least 1200 px wide; below that a pinned panel falls back to preview, which is why `canPin` exists.

## i18n

Add exactly these keys, in all four locales, keeping the file alphabetical.

| Key | ro | en | hu | de |
| --- | --- | --- | --- | --- |
| `nav.railLabel` | Navigare principală | Primary navigation | Fő navigáció | Hauptnavigation |
| `nav.sections` | Secțiuni | Sections | Szakaszok | Bereiche |
| `nav.panelLabel` | Conținutul secțiunii | Section contents | Szakasz tartalma | Bereichsinhalt |
| `nav.pinPanel` | Fixează panoul | Pin panel | Panel rögzítése | Panel anheften |
| `nav.unpinPanel` | Eliberează panoul | Unpin panel | Panel feloldása | Panel lösen |
| `nav.closePreview` | Închide previzualizarea | Close preview | Előnézet bezárása | Vorschau schließen |
| `sidebar.continue` | Continuă de unde ai rămas | Continue where you left off | Folytatás ott, ahol abbahagytad | Weiter, wo du aufgehört hast |
| `sidebar.emptySets` | Nu există seturi încă. | No sets yet. | Még nincsenek feladatsorok. | Noch keine Lernsets. |
| `sidebar.emptyQuestions` | Nu ai întrebări salvate. | No saved questions yet. | Még nincs mentett kérdésed. | Noch keine gespeicherten Fragen. |
| `sidebar.newQuestion` | Întrebare nouă | New question | Új kérdés | Neue Frage |
| `sidebar.startSet` | Începe setul | Start set | Feladatsor indítása | Set starten |
| `sidebar.overallProgress` | Progres general | Overall progress | Összesített haladás | Gesamtfortschritt |

Section titles reuse `common.home`, `nav.sets`, `nav.myQuestions`.

## Persistence

`src/app/services/rail-preference.ts` mirrors `src/app/services/theme.ts`:

```ts
export const RAIL_STORAGE_KEY = "sidebar-panel-pinned";

export interface RailPreferenceShape {
  readonly pinned: Stream.Stream<boolean>;
  readonly current: () => boolean;
  readonly change: (pinned: boolean) => Effect.Effect<void>;
}

export const createRailPreference = (): RailPreferenceShape => ...
export const DEFAULT_PINNED = false;
```

Read failures and write failures are ignored, exactly like the theme service. Storage key `sidebar-panel-pinned`, values `"true"` and `"false"`. Provide a `Layer` in the same style as `ThemeService`.

## Slices

Each slice owns these files and nothing else.

| Slice | Files |
| --- | --- |
| W1 locales | `src/locales/ro/tr.json`, `src/locales/en/tr.json`, `src/locales/hu/tr.json`, `src/locales/de/tr.json` |
| W1 tooltip | `src/app/ui/tooltip.ts` |
| W1 preference | `src/app/services/rail-preference.ts` |
| W1 sections | `src/app/components/sidebar/AppSidebarSections.ts` |
| W2 utilities | `src/app/components/SidebarUtilities.ts`, `src/app/components/AppSidebarLeft.ts` |
| W3 rail | `src/app/components/AppSidebarRail.ts`, `src/app/components/AppSidebarPanel.ts` |
| Coordinator | `src/app/components/AppShell.ts`, `src/index.css`, `src/app/pages/categoria/TestView.ts` |

## Rules

- No comments in source.
- No React imports. Effect UI `Html` only.
- Arrow functions assigned to `const`, defined above use.
- CSS owns motion. State owns discrete states only. No animation frames in the model.
- Do not run `vp test`, `vp build`, Playwright, or a dev server. Run `vp check` only.
- Do not touch `src/app/components/AppShell.ts`, `src/index.css`, or any file outside your slice.
- Report the exact commands you ran with their exit codes.
