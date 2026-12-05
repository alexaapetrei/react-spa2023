# Question edit sheet

Status: implemented.

## Goal

Editing a saved question happens in a bottom sheet that starts completely off-screen and opens to half height. The new-question tab stays a create form and never enters edit mode.

## Discrete states

- `closed`: height 0, fully below the viewport, `inert` and `aria-hidden`. Nothing is visible and no control is focusable.
- `half`: half the viewport height, the height the sheet opens at.
- `full`: the viewport minus a 16 px top gap, reached by pulling the handle up.
- `dragging`: transient, height follows the finger between the states.

The edit trigger on a question row opens the sheet at `half`. The sheet is mounted once a question is chosen, so closing can animate down to height 0 and keep the chosen question for the next open.

Every open resets the content to the top and focuses the question text field with the caret at the end, so the current text is visible and ready to update.

## Triggers

- Pencil on a custom or built-in row: choose the question and open at `half`.
- Close button in the header: `closed`.
- Backdrop tap: `closed`.
- Escape: `closed` when open and no drag is active.
- Handle drag down past the midpoint or faster than 0.5 px/ms: `closed`.
- Handle drag up past the midpoint or faster than 0.5 px/ms: `full`.
- A drag that ends between snap points settles on the nearest one.
- Save or cancel inside the form: `closed`, stay on the current tab.

## Gesture

- Drag starts on the handle with pointer capture.
- Height follows the finger, clamped to `[0, viewport - 16]`.
- A move under 10 px is a tap and changes nothing.
- Snap points are 0, half height, and full height. A fast release moves one snap point in its direction.
- The drag settles with the shared `linear()` spring curve and duration helpers.

## Layout

- Bottom anchored, `max-w-lg`, centred on every width.
- Rounded top corners, top border, backdrop behind it while open.
- The header carries a grabber, the question text, and a close button with an X icon.
- Content scrolls inside the sheet; the page behind locks scroll while open.
- Save and cancel form a sticky footer inside the sheet: one row, a top border, and safe-area bottom padding so body content never shows below it.
