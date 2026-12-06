# Category sheet: list and edit views

One sheet, two views. No nested drawers, no second scrim.

## States

| View   | Shows                                                         |
| ------ | ------------------------------------------------------------- |
| `list` | Header (title, New), category rows, hidden/removed section    |
| `edit` | Header (back, title, Save), name field, language tabs, status |

The view is derived from the panel model: `edit` while `creating` is true, otherwise `list`.

## Triggers

| Action     | From | Result                                                 |
| ---------- | ---- | ------------------------------------------------------ |
| Tap New    | list | `edit` with empty labels, sheet expands to full        |
| Tap pencil | list | `edit` with the category labels, sheet expands to full |
| Tap back   | edit | `list`, sheet returns to half                          |
| Save       | edit | persists, then `list`, sheet returns to half           |
| Escape     | edit | `list`; Escape again closes the sheet                  |
| Tap a row  | list | selects the category and closes the sheet              |

## Layout

Edit view header is pinned: back icon (44×44 min), title, Save as a text button. Save is disabled while saving or when no language has text. The body scrolls inside the sheet.

List view keeps the current header (title plus New) and rows.

## Motion

Switching views cross-fades the body and slides it 12px horizontally (list → edit slides in from the right, edit → list from the left). The sheet height change uses the existing sheet motion. Only the body animates; the header does not move.

## Accessibility

- The back control is a button with `aria-label` from `common.back`.
- Save keeps `type="button"`; submitting is the panel's existing save path.
- Focus moves to the name field when the edit view opens and back to the New button or the edited row when it returns to the list.
- The sheet keeps `role="dialog"`, `aria-modal` and its focus trap.

## Out of scope

- Nested sheets.
- Lifting the question editor's actions into its header.
- Route-based editing.
