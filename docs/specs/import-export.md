# Spec Delta: Export everything and explain import mistakes

Status: implemented. Extends section 10 of `docs/specs/custom-categories.md`.

## Objective

Let a user export their whole question library as one ZIP whose `set.json` they can read and edit in any text editor. When they import it again, show them exactly what is wrong instead of one generic failure.

"Everything" means all visible question content: every built-in question and its image, every custom question and category, every built-in edit, and every correct answer. Built-in categories the user removed from their sets are excluded, along with their questions. Progress, answer history, statistics, and app settings are also excluded.

Today the export only contains custom questions, custom categories, and built-in edits. Built-in questions and their images are missing even though users can edit the JSON.

## Current Behavior

- `exportSet` writes custom questions plus custom categories and their images.
- Built-in question edits (`questionEdits`, `questionEditContent`) are not exported.
- Export is disabled when `customQuestions` is empty, even if built-in edits exist.
- `parseQuestionSetZip` validates structure but throws the first `Error` string.
- `ZipPanel` maps every parse or import failure to `custom.importError`: one generic sentence.
- The ZIP layout is `set.json` plus `images/`.

## New Behavior

### Export

- Export is enabled when at least one visible built-in category, custom question, or built-in edit exists.
- An empty export is not a valid template; keep the button disabled when there is no visible question content.
- The archive contains:
  - every visible built-in category and its questions;
  - every built-in question image under `images/`;
  - all custom questions;
  - all custom categories, including empty ones;
  - all built-in edits merged into the built-in questions;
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
  ],
  "builtins": [
    {
      "id": "a-1066",
      "category": "a",
      "image": "images/builtin-a-1066-image.jpg",
      "languages": {
        "ro": {
          "correct": ["c"],
          "question": { "text": "Care dintre indicatoare..." },
          "answers": {
            "a": { "text": "indicatorul 1" },
            "b": { "text": "indicatorul 2" },
            "c": { "text": "indicatorul 3" }
          }
        }
      }
    }
  ]
}
```

- Custom questions stay id-less; import mints new ids.
- Built-in questions carry their id, category, shared image, and per-language content. A top-level `image` is the bundled image; a language entry may have its own `image` for an edited language.
- The older `edits` array is still accepted for v3 files written by the previous release. New exports merge edits into `builtins`.
- Version 1 and 2 files still import unchanged.

### Import

- Version 3 rejects a document with no questions, edits, or built-ins: the set must contain question content.
- Built-in questions:
  - id must belong to a built-in question;
  - every language entry is validated against that language's answers and correct keys;
  - the incoming content is compared with the bundled question in the same language;
  - only the languages that differ are written as overrides;
  - a full export with unchanged built-ins writes no overrides;
  - a built-in question whose category is hidden locally stays hidden; the import does not change hidden state.
- Older `edits` entries still overwrite that built-in question. New exports use `builtins`.
- Categories and questions follow the current v2 rules.
- Everything is validated before any write.
- The import report includes imported questions, written built-in overrides, created categories, and restored built-in categories.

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
  - built-in image missing or unsupported;
  - file larger than the size limit.
- The import panel shows the first issue and the remaining count; a list shows all collected issues. Keep the existing generic message as a fallback when no issue detail exists.

### Architecture decisions

- Validate structure with Effect Schema; keep domain rules in `validateDraft` and the import planner.
- Return typed issue codes plus `path` and interpolation params. Translate codes in the UI with i18next. Paths stay untranslated.
- Capture the selected TinyBase tables synchronously before any asynchronous ZIP or media work.
- Use asynchronous fflate for ZIP reads and writes on large files; do not recompress JPEG, PNG, WebP, AVIF, or GIF entries.
- Write categories, custom questions, edit rows, and media metadata in one synchronous TinyBase transaction. Do not run asynchronous media work inside it.
- Keep app-level `updatedAt` on edits as file metadata. Do not use `MergeableStore` merge metadata for import, and do not call `merge()`.
- Keep TinyBase schema version 4 for per-language correct answers in content rows. Only the file format is version 3.
- Built-in images are loaded from `/img/${category}/${imageIndex}.jpg` with bounded concurrency and included in the archive.
- Keep existing v2 category collision behaviour: reuse an existing custom category id and keep its local labels. Import never renames a category.
- The draft/UI model for custom questions has one image per question and one per answer, shared across languages. Built-in questions have a shared bundled image and may have per-language override images.

## Success Criteria

- Export is enabled when visible built-in questions exist, even with zero custom questions or edits.
- Export is disabled when every built-in category is hidden and there are no custom questions or edits.
- A round trip of built-in questions and images, custom questions, custom categories, edits, and images restores all of them.
- Hidden built-in categories and their questions are absent from the export.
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
- Removing a bundled built-in image through the JSON file. Text, answers, and correct answers can be edited; image removal is not represented yet.
- Server sync or accounts.
- A visual JSON editor.

## Open Questions

None. Decisions taken: all visible built-in and custom question content; hidden categories excluded; per-language built-in overrides; images included; empty export is not valid.
