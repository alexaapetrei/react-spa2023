# Custom categories and optional translations

Status: implemented. Source: wayfinder map #10 and decision tickets #11, #12, #13, #14, #15, #16, #17, #19, #20.

## 1. Goal

Users create their own categories alongside the built-in `a`–`t`/`dan` sets. Categories carry names in four languages. A question is authored in a primary language; translations are optional. Existing custom questions, progress, routes, and `set.json` import/export keep working.

## 2. Invariants

- **Offline-first, device-only.** No backend, accounts, or sync. Portability is a user-initiated ZIP export/import.
- **Category identity is a ULID.** Display names are labels, never identity. Duplicate names are allowed.
- **Category owns Questions; Question owns Answers; Progress accrues to the Category.**
- **No orphans.** A question is written only with an existing category id. Deletion cascades.
- **Media is content-addressed and shared.** Delete references, then sweep; never delete a blob another question still uses.

## 3. Domain model

```
Category
  id          ULID (custom) or dataset key (built-in), canonical lowercase
  labels      { ro?, en?, de?, hu? }   at least one non-empty
  builtIn     boolean
  hidden      built-in only, device-local

Question
  id          <categoryId>-custom-<createdAtBase36>-<rand>
  categoryId  Category.id
  primaryLang ro | en | de | hu
  content     per-language { q, ans }

Answer
  key         single character, a–t
  content     per-language { text, imageId? }

Progress
  questionId, categoryId, verdict, answeredAt, attempts
```

Built-in category ids come from the dataset (`a`, `b`, `c`, `d`, `e`, `r`, `t`, `dan`). They are not regenerated and never change.

## 4. Storage

### 4.1 TinyBase tables

`categories`

| cell                                          | type             |
| --------------------------------------------- | ---------------- |
| `labelRo` / `labelEn` / `labelDe` / `labelHu` | string, optional |
| `createdAt`                                   | number           |
| `updatedAt`                                   | number           |

`hiddenCategories` — one row per hidden built-in; row id is the built-in key, with `hiddenAt`.

`customQuestions` gains `primaryLang` (enum of the four languages). Its `categoria` cell now holds a category id.

`customContent` and `media` are unchanged.

### 4.2 Built-in labels

A bundled data file (`category-labels.json`), keyed by dataset id, with four slots each. Not seeded into the store. Completeness is enforced by a test: every dataset key has all four labels.

### 4.3 Registry

One module is the only way to read categories:

- `list()` — ordered: built-ins in dataset order, then customs by `createdAt` (id tiebreak), hidden built-ins excluded.
- `listIncludingHidden()` — for the management list and restore UI.
- `byId(id)` — canonical lowercase lookup.
- `labelFor(category, language)` — fallback order `language → ro → en → de → hu → first non-empty`.
- `isBuiltIn(id)`.

Sets, routes, the question form, search, and import consume this registry. No caller uses `CATEGORY_IDS` directly anymore.

### 4.4 Schema version

`USER_SCHEMA_VERSION` becomes `2`. New tables read as empty on an existing store. No data is rewritten. `lastCategoria` is unused today and is removed.

## 5. Migration and compatibility

- Existing custom questions keep their ids and their `categoria` values, which are built-in keys. No rewrite.
- Existing content rows are unchanged.
- `primaryLang` is resolved for old rows on read: `ro` if Romanian content exists, otherwise the first language with content in `ro → en → de → hu` order. It is persisted on the next edit.
- Progress rows already carry `categoria`; new code prefers it. Legacy rows without it fall back to the id prefix.
- Opening an old store must never show a data-loss or empty-category state.

## 6. Category lifecycle

### 6.1 Create

- Four label inputs, one per language.
- At least one non-empty label required, at creation and at all times. Labels are trimmed and capped at 40 characters.
- No duplicate-name check. Two categories may share a name.
- A new ULID is generated locally from `crypto.getRandomValues` (26-char Crockford base32, lowercase). No new dependency.
- A category may be created with zero questions and stay empty.

### 6.2 Rename

- Edits labels only. The id and all URLs stay the same. No progress or question rewrite.
- A rename that empties the last non-empty label is refused.
- A rename into any other existing name is allowed.

### 6.3 Delete a custom category

- Action lives on My Questions (category drawer/rail), not on Sets cards. Label: **Delete**.
- A drawer states: category label, question count, answered count, attempt count, and that deletion is permanent. Then a slide-to-confirm: drag to the end, `End` key works, early release resets. A failed delete keeps the drawer open.
- An empty category (no questions, no progress) gets a plain confirm, no slide.
- Cascade inside a transaction: delete the category's `customQuestions` rows, all its `customContent` rows, and its progress rows.
- After commit, collect image ids still referenced by every remaining content row and call the existing media sweep. Shared blobs survive.
- Navigate to My Questions with a "Category deleted" notice. Any live `/categoria/<id>` route then renders the unresolved-category card.
- Already-exported ZIPs are untouched.

### 6.4 Remove a built-in (local)

- Sets card overflow: **Remove from sets**.
- Simple confirm naming the category and the number of the user's own questions filed there; states that nothing is deleted and it can be restored.
- Hidden built-ins disappear from Sets, totals, search, pickers, and the right rail. Their custom questions, images, and progress stay.
- `/categoria/<hidden-id>` shows "This category is removed from your sets" with **Restore**.
- My Questions has a **Removed categories** section, shown only when non-empty. One row per built-in, label + Restore, one at a time. No restore-all.
- Hidden state lives in `hiddenCategories`; clearing app data restores defaults. It is never exported.
- Importing a ZIP with questions for a hidden built-in restores that category and reports it in the import result.

## 7. Routing and navigation

- `/categoria/:categoria/:nr` accepts any non-empty category string. The parser is syntactic; the registry decides existence.
- Resolution is case-insensitive; ids are canonical lowercase. Printed hrefs are lowercase. Labels are never lowercased.
- Unknown id: status card with "category not found" and a Back to Sets link. No redirect, no auto-create, no quiz chrome or right rail.
- Out-of-range `nr` for a non-empty category keeps today's finished-card behaviour.
- Empty custom category: dedicated "No questions yet" state with **Add a question**, linking to `/intrebari?category=<id>`. The retake route says there is nothing to retake.
- `CustomQuestions` accepts an optional `category` search param that preselects the category; unknown values are ignored.
- Display labels resolve once at App level through the registry. `documentTitle` receives the resolved label as an argument instead of resolving itself.

## 8. Surfacing

- **Sets** renders the registry: built-ins in dataset order, customs by creation. One card component for both; label from the registry, never the uppercased id.
- Totals: built-in = dataset questions + custom questions filed there; custom = its own questions only.
- A zero-question custom category still renders and links to its empty category page.
- Empty grid (all built-ins hidden, no customs): one card — **"Add your own categories and questions"** — with a button to My Questions.
- **Stats** group by the progress row's `categoria` cell; id-prefix fallback only for legacy rows. `clearCategory` follows the same rule.
- **Search** results use resolved category labels and include only visible categories.
- Home and the left sidebar are unchanged. Sets is the entry point.

## 9. Language model

- `primaryLang` per custom question. New questions default to the current UI language.
- The question text and every answer need text or an image in the primary language. Other languages are optional.
- Translations are all-or-nothing per language: a language is either complete (question + every answer) or absent. Half-translated languages are not saved.
- Changing the primary language is allowed only to a complete language. It changes fallback only; no content is moved.
- When the UI language has no complete translation, the whole question renders in its primary language. Never mix items from different languages in one question.
- Category labels fall back `UI language → ro → en → de → hu → first non-empty`. Empty slots are legitimate.
- Search finds a question by its primary text in any UI language, and by each actual translation.

## 10. Import / export

### 10.1 v2 document

```json
{
  "format": "first-principles-question-set",
  "version": 2,
  "categories": [
    {
      "id": "01j8z6m8c9x4q2v7w3t5y6b1n0",
      "labels": { "ro": "Legislație nouă", "en": "New legislation" }
    }
  ],
  "questions": [
    {
      "categoryId": "01j8z6m8c9x4q2v7w3t5y6b1n0",
      "primaryLang": "ro",
      "v": "a",
      "q": { "text": { "ro": "Care este viteza maximă în localitate?" } },
      "ans": {
        "a": { "text": { "ro": "50 km/h" } },
        "b": { "text": { "ro": "60 km/h" } }
      }
    }
  ]
}
```

- Only non-empty label slots and language slots are written.
- Question ids are not exported. Import always mints new question ids, so importing the same ZIP twice duplicates the questions.
- ZIP layout, `images/`, filename, and the 100 MB archive limit are unchanged.

### 10.2 Import rules

- Validate the whole file first; one bad question rejects everything. No partial writes.
- Accept version 1 and 2; reject others with the existing unsupported-set error.
- A category is resolved by id:
  - id exists locally → reuse it, keep local labels (import never renames);
  - id new → create it with imported labels, even if the name already exists.
- Duplicate names never block import. The grid renders each as its own card.
- v2 references a category id that is not defined in the file → reject the file.
- v1 uses category names: a name equal to a built-in id maps to that built-in; any other name creates a category with a new ULID, label in the current UI language, other slots empty.
- v1 questions default `primaryLang` per the migration rule.
- Answer keys stay `a`–`t`.
- If an imported question points at a hidden built-in, restore it.
- Progress, hidden state, built-in definitions, and UI language never travel.

### 10.3 Images

- New uploads through the form are capped at 1 MB. Existing larger images are left alone.
- Imports accept the images an archive contains (so v1 files still work); the 1 MB cap is not retroactively enforced.
- Storage exhaustion shows a plain out-of-space message. Paid or expandable storage is out of scope.

## 11. Form UX

Winning structure: one My Questions page with a page-level selected category.

- **Mobile:** the app header splits into two parts: the page title on the left, and a category control on the right showing the selected label, its question count, and a grip. Tap the control to open the category drawer to half the screen; drag it down to pull the drawer from offscreen above the top bar. The drawer slides in over the header, ends above the bottom edge with a grab handle, has no shadow while closed, and locks the page behind it. Pull the handle down for the full drawer, up to close, or dismiss with the backdrop or Escape.
- **Desktop:** the same content as a left rail.
- **No card-in-card containers:** sections sit on the page, separated by spacing and a rule. Inputs and the bottom sheet are the only surfaces.
- The form and the question list inherit the selected category; no category dropdown inside the form on mobile.
- Drawer/rail groups: built-in sets, my categories, removed.
- Per-row overflow: rename and delete for custom categories, remove for built-ins.
- Rename opens the editor on the name field, focused with the caret after the current label; the drawer scrolls the editor into view.
- Create: four stacked label inputs; at least one required; no duplicate check.
- Question form: primary-language select, language tabs with a missing-translation marker, answers, correct checkboxes, image picker (1 MB), Save on the page.
- Import/export has its own tab on My Questions, next to the new-question and saved-question tabs.
- Empty custom category: "No questions yet" plus Add question in the same page context.
- Accessibility: sheet and drawer are focus-trapped and dismissible; the slide has a keyboard path (`End`); every input has a label; tap targets at least 44 px.

## 12. Acceptance criteria

- [ ] Create a category with only a Romanian name; it appears last in Sets with 0 questions; reload keeps it.
- [ ] Create a second category with the same name; both render and both are independently deletable.
- [ ] Rename a category; its URL, questions, and progress are unchanged.
- [ ] A question with only a primary language displays in that language under every UI language.
- [ ] A language is either completely translated or marked absent; a partial translation cannot be saved.
- [ ] Remove a built-in; it leaves Sets, search, and pickers; its URL offers Restore; restoring returns its old counts and progress.
- [ ] Delete a custom category with questions: drawer shows question/answered/attempt counts, slide confirms, progress is gone, a shared image survives.
- [ ] Empty category deletes with a plain confirm and no slide.
- [ ] Export to a ZIP, import into a fresh store: category ids and labels, questions, and primary languages return.
- [ ] Import a v1 ZIP: built-in names map to built-ins, other names create categories, questions import.
- [ ] Importing the same ZIP twice duplicates questions but never errors on duplicate category names.
- [ ] An existing store from before this change opens with all custom questions and progress intact.
- [ ] An image above 1 MB is refused in the form with a clear message; an image already larger, or arriving through import, still displays.
- [ ] Every route, title, header, and right rail shows the resolved category label, including custom and translated ones.

## 13. Non-goals

- Accounts, server sync, or any backend.
- Translating built-in question content and images (labels only).
- Renaming built-in categories or changing their dataset order.
- Drag-to-reorder custom categories.
- Undo or restore after a cascade delete.
- Paid or expandable storage.
- Merging duplicate categories.

## 14. Testing

- Unit: ULID generator and lowercase canonicalization; label rules; registry ordering and filtering; `primaryLang` inference; all-or-nothing translation validation; v2 parse/emit; v1 normalization; collision-by-id reuse.
- Storage: add a table and bump the schema without touching existing rows; reopen an old store; remove `lastCategoria`.
- Media: cascade delete + sweep removes only unreferenced blobs; a shared image survives.
- Play tests: create category, rename, remove/restore built-in, empty and destructive delete flows, import/export round trip, invisible-hidden-category URL.
- Regression: existing quiz, retake, progress, search, and `set.json` v1 tests stay green.

## 15. Risks

- **Media sweep cost** grows with content rows; run it after the delete transaction, not per row.
- **Duplicate names** are allowed by design and can confuse; the id keeps them correct, and deletion is the escape hatch.
- **Primary-language inference** on old data is a heuristic; surface it in the form so the user can confirm.
- **Label fallback** can show a language the user did not expect; the fallback chain is fixed and documented.
- **Route lowercasing** is load-bearing for ULIDs; keep ids canonical lowercase at every boundary.
