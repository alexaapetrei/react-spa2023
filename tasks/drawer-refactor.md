# Drawer settle

**Outcome: CSS owns the motion.** The release writes `--drawer-x`, `--drawer-duration` and
`--drawer-ease` (a `linear()` spring curve from `drawer/ease.ts`) on the shell wrapper. The content,
the panel and the dim each transition their own property from those variables, so the compositor
animates and no message, render or style write happens per frame. Measured on a phone viewport:
release at 150px reaches 288px in ~183ms; a flick released at 50px reaches it in ~178ms; a closing
drag released at 108px reaches 0 in ~121ms; all monotonic, panel and dim in step.

Two things the first CSS cut got wrong and this one fixes: the panel formula is
`0.3 * (x - 18rem)` on the left and `0.3 * (x + 18rem)` on the right, because the resting position
is zero and the trail appears only mid-drag, and the whole block sits in a `< 48rem` media query so
the sticky desktop rails keep `translate: none`.

**Why the JavaScript attempts failed.** `BrowserHost` runs Commands and Subscriptions on
`HtmlScheduler`, which slices fiber work into browser tasks with a 5ms budget (`postTask`, then
`MessageChannel`, then `setTimeout`). A rAF subscription therefore queues a task per frame and the
message lands a task later, out of step with the paint it was meant to drive. Animating through
messages fights that pipeline; animating through CSS does not need it at all.

The earlier findings below are kept because they are still true.

## Earlier attempts (reverted)

Two JavaScript settles were built, measured and abandoned. The first routed
`HtmlSubscription.onAnimationFrame` into a `SpringFrame` message; the second ran a `Mount`-scoped
`Effect.sleep` loop writing `style.translate`. Both were 4-6 times slower than the CSS transition
(150px to 245px over 700ms, and outright stalling once the frame subscription was hoisted) because
they put a browser task between the frame and the paint. Neither is worth reviving.

## Findings worth keeping

- `WindowEvents` in the pinned snapshot declares only `focus` and `blur`. `onWindow("pointermove")`
  does not typecheck, although `listenFor("window", ...)` attaches any event at runtime. A local
  type-only augmentation makes it compile; delete it when a snapshot declares pointer events.
- `play.fire` dispatches element events only and never reaches window subscriptions. Drive window
  events with `TestGlobalEvents.fire("window", ...)`.
- `UiAtom.share` would let a tiny surface re-render per frame, but the render still costs more than
  a compositor transition. Only worth it where the animated value must also be read in JS.
