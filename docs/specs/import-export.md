# Spec Delta: Export everything and explain import mistakes

Status: implemented. Extends section 10 of `docs/specs/custom-categories.md`.

## Objective

Let a user export their whole question library as one ZIP whose `set.json` they can read and edit in any text editor. When they import it again, show them exactly what is wrong instead of one generic failure.

"Everything" means question content only: questions, answers, correct answers, categories needed to hold them, and their images. It excludes progress, answer history, statistics, hidden-category state, and app settings.

Today the export button is disabled with zero custom questions, and the file contains only custom questions and custom categories. Built-in question edits are left out. The parser already rejects malformed files, but the UI throws away its message.

## Current Behavior

- `exportSet` writes custom questions plus custom categories and their images.
- Built-in question edits (`questionEdits`, `questionEditContent`) are not exported.
- Export is disabled when `customQuestions` is empty, even if built-in edits exist.
- `parseQuestionSetZip` validates structure but throws the first `Error` string.
- `ZipPanel` maps every parse or import failure to `custom.importError`: one generic sentence.
- The ZIP layout is `set.json` plus `images/`.

## New Behavior

### Export

- Export is enabled when at least one custom question or built-in edit exists. Custom categories alone do not enable it.
- An empty export is not a valid template; keep the button disabled when there is no question content.
- The archive contains:
  - all custom questions;
  - all custom categories needed by those questions, including empty ones;
  - all built-in question edits;
  - every image referenced by those items.
- `set.json` moves to version 3. Field names are readable in v3; v1/v2 names are normalized on import:

```json
{
  "format": "first-principles-question-set",
  "version": 3,
  "categories": [{ "id": "...", "labels": { "ro": "..." } }],
  "questions": [
    {
      "category": "...",
      "primaryLanguage": "ro",
      "correct": ["a"],
      "question": { "text": { "ro": "..." }, "image": "images/1-q.jpg" },
      "answers": {
        "a": { "text": { "ro": "..." } },
        "b": { "text": { "ro": "..." } }
      }
    }
  ],
  "edits": [
    {
      "id": "a-12",
      "category": "a",
      "updatedAt": 1760000000000,
      "primaryLanguage": "ro",
      "correct": ["a"],
      "question": { "text": { "ro": "..." } },
      "answers": {
        "a": { "text": { "ro": "..." } },
        "b": { "text": { "ro": "..." } }
      }
    }
  ]
}
```

- Custom questions stay id-less; import mints new ids.
- Built-in edits carry the built-in question id because they overwrite that question, plus `updatedAt` as visible metadata.
- Version 1 and 2 files still import unchanged.

### Import

- Version 3 rejects a document with no questions and no edits: the set must contain question content.
- Built-in edits:
  - id must belong to a built-in question;
  - an existing edit for that id is replaced;
  - an edit for an unknown or custom id is a validation error;
  - `updatedAt` is accepted, shown in the report, and does not block the overwrite in this version.
- Categories and questions follow the current v2 rules.
- Everything is validated before any write.
- The import report includes imported questions, replaced/added edits, created categories, and restored built-in categories.

### Parser feedback

- Parsing returns a list of issues instead of throwing one string:

```ts
interface QuestionSetIssue {
  readonly code: QuestionSetIssueCode;
  readonly path: string;
  readonly message: string;
  readonly params?: Readonly<Record<string, string | number>>;
}
```

- Paths name the exact JSON location, for example `questions[3].answers.b.text.ro` or `edits[0].id`.
- Collect up to 20 issues; do not stop at the first.
- Cover at least these cases with a readable message:
  - not a ZIP, missing `set.json`, invalid JSON, unsupported format/version;
  - no questions and no edits;
  - category id duplicated or missing labels;
  - question references an undefined category;
  - invalid answer key, invalid correct answers, empty content;
  - missing image file or unsupported image format;
  - edit id unknown or not built-in;
  - file larger than the size limit.
- The import panel shows the first issue and the remaining count; a list shows all collected issues. Keep the existing generic message as a fallback when no issue detail exists.

### Architecture decisions

- Validate structure with Effect Schema; keep domain rules in `validateDraft` and the import planner.
- Return typed issue codes plus `path` and interpolation params. Translate codes in the UI with i18next. Paths stay untranslated.
- Capture the selected TinyBase tables synchronously before any asynchronous ZIP or media work.
- Use asynchronous fflate for ZIP reads and writes on large files; do not recompress JPEG, PNG, WebP, AVIF, or GIF entries.
- Write categories, custom questions, edit rows, and media metadata in one synchronous TinyBase transaction. Do not run asynchronous media work inside it.
- Keep app-level `updatedAt` on edits as file metadata. Do not use `MergeableStore` merge metadata for import, and do not call `merge()`.
- Keep TinyBase schema version 3. Only the file format moves to 3.
- Keep existing v2 category collision behaviour: reuse an existing custom category id and keep its local labels. Import never renames a category.
- The current draft/UI model has one image per question and one per answer, shared across languages. v3 uses a single `image` path per content. Per-language images are a separate feature, not part of this change.

## Success Criteria

- Export is enabled with zero custom questions when at least one built-in edit exists.
- Export stays disabled when there is no custom question and no edit.
- A round trip of custom questions, custom categories, edits, and images restores all of them.
- Importing an empty set fails with a clear "no questions" message.
- A malformed field shows its JSON path and a useful message in the import panel.
- A valid v1 or v2 file still imports.
- No partial writes after any validation failure.
- The exported JSON can be edited by hand and re-imported.

## Boundaries

- Always: keep v1 and v2 import compatibility; validate before writing; keep media references intact.
- Ask first: changing the ZIP layout beyond `set.json` + `images/`, adding edit history tables, or changing overwrite semantics for edits.
- Never: export media not referenced by exported content; silently drop malformed records; log question text or media.

## Out of Scope (Deferred)

- Edit history, versioning, and a UI for viewing historical versions.
- Timestamp-based conflict resolution (last writer wins, skip older imports).
- Cross-database atomic media writes. A failed import can leave unreferenced blobs; the existing media sweep removes them.
- Multi-tab import/export locking and persistence-error reporting.
- Progress, answer history, statistics, hidden-category state, language, and theme settings.
- Exporting the full built-in corpus as editable questions.
- Server sync or accounts.
- A visual JSON editor.

## Open Questions

None. Decisions taken: question content only; overwrite edits; empty export is not valid; edit timestamps are metadata only for now.
