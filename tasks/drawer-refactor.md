# Drawer re-architecture

**Outcome: reverted.** The frame-driven spring (D1) and the subscription rewrite (D2/D3) were built
and tested, then abandoned: driving the settle through messages at 60 fps made the drawer visibly
slower than the CSS transition it replaced, in every measurement. The drawer keeps its CSS
transition settle. The findings below are kept because they are still true and still useful.

Rebuild the drawer on Effect UI primitives: pointer input and viewport as subscriptions, the
release as an animation-frame spring, and the in-flight offset outside the component Model so the
shell does not re-render on every `pointermove`.

Behaviour must not change. Every existing test stays; `AppShell.play.test.ts` and
`AppShell.story.test.ts` are the acceptance suite.

Rules: work in `/home/alapet/worktrees/react-spa2023-tinybase` on `tinybase-state-layer`. No source
comments. Named exports. Gate with `pnpm exec ultracite check`, `vp check --no-fmt --no-lint`,
`vp test run`, `vp build`. Do not commit. Do not edit a file outside your task's list.

## Where the code is today

- `src/app/components/swipe.ts` — geometry: threshold, rubber band, velocity window, commit.
- `src/app/components/AppShell.ts` — the 17-message machine, window listeners via `Stream.callback`,
  the CSS transition settle, `isMobileViewport()` read inside `update`.
- `src/app/components/AppShell.story.test.ts` — stories plus `Story.check` invariants.

## Tasks

### D1 — spring (new file, no dependencies)

`src/app/components/drawer/spring.ts` + `spring.test.ts`.

```ts
export const SPRING_STIFFNESS = 300;
export const SPRING_ZETA = 0.95;

export interface SpringState {
  readonly x: number;
  readonly vel: number;
}

export const springStep = (state: SpringState, target: number, dt: number): SpringState;
export const springSettled = (state: SpringState, target: number): boolean;
export const springFrom = (x: number, velocityPerMs: number): SpringState;
export const SPRING_MAX_STEP = 1 / 30;
```

- Semi-implicit Euler: `a = -k(x - target) - c*vel`, `vel += a*dt`, `x += vel*dt`, `c = 2*sqrt(k)*zeta`.
- `springSettled` is `< 0.5` px from target and `< 5` px/s.
- `springFrom` converts a px/ms release velocity into the state's px/s velocity (`* 1000`).
- Tests: a spring from 0 to 288 settles and never oscillates past 288 by more than 1 px; a release
  at 1 px/ms reaches the target faster than one at 0.1; a state inside the threshold reports settled.

### D2 — viewport as a subscription (new file, no dependencies)

`src/app/components/drawer/viewport.ts` + `viewport.test.ts`.

```ts
export const MOBILE_QUERY = "(max-width: 767px)";
export const mobileViewportSubscription = <Msg>(handler: (mobile: boolean) => Msg) =>
  HtmlSubscription.onMediaQuery(MOBILE_QUERY, handler);
```

- Also export `isNarrow(width: number): boolean` as the pure fallback, and a
  `viewportMatches(): boolean` that prefers `matchMedia` and falls back to `innerWidth < 768`.
- Nothing else. Do not touch `AppShell.ts` or `swipe.ts`.
- Tests: `isNarrow` boundaries; `viewportMatches` with a stubbed `matchMedia` and with none.

### D3 — input as subscriptions (new file, needs a fake host)

`src/app/components/drawer/gesture.ts` + `gesture.test.ts`.

```ts
export interface DragHandlers<Msg> {
  readonly move: (sample: PointerSample) => Msg;
  readonly end: (sample: PointerSample) => Msg;
  readonly cancel: (pointerId: number) => Msg;
}

export interface PointerSample {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

export const dragSubscriptions: <Msg>(handlers: DragHandlers<Msg>) => readonly Subscription<Msg>[];
```

- Built from `HtmlSubscription.onWindow("pointermove" | "pointerup" | "pointercancel", …)`, three
  subscriptions, each mapping to the handler and stamping `Date.now()` into the sample.
- The caller decides when to mount them by returning them from `subscriptions` only while a drag is
  live — the helper takes no "active" flag. Say so in the file's export shape, not in a comment.
- Tests: a small harness component that mounts the returned subscriptions and reports what the
  handlers received; assert a `pointermove` yields the pointer id and coordinates, a `pointerup`
  yields the end handler, a `pointercancel` yields the id. Do not test `AppShell`.

**D3 result.** `WindowEvents` in the pinned snapshot declares only `focus` and `blur`, so
`onWindow("pointermove")` does not typecheck on its own. `onWindow` delegates to
`listenFor("window", event, handler)`, which attaches any event name at runtime, so `gesture.ts`
widens the interface locally with a type-only module augmentation. Delete that augmentation if a
future snapshot declares pointer events on `WindowEvents`. Window events are not reachable through
`play.fire`; tests drive them with `TestGlobalEvents`.

### D4 — offset outside the Model (coordinator)

An Atom holding the in-flight offset, written by the gesture and read by one small component that
writes `translate` and `opacity` as CSS custom properties. Not delegated: the `UiAtom.share` /
`AtomRegistry` interaction is the subtlest API here and a wrong guess costs more than it saves.

### D5 — integration (sequential, after D1–D4)

`AppShell.ts`, `swipe.ts`, `swipe.test.ts`, `AppShell.story.test.ts`, `AppShell.play.test.ts`.

- `mobile` becomes a Model field fed by `mobileViewportSubscription`; delete `isMobileViewport()`.
- The three window listeners become `dragSubscriptions`, mounted only while `drag !== null`.
- The settle becomes `springStep` on `onAnimationFrame`, replacing `settleMs` and the CSS
  transition; the model keeps `open`, the side and the phase, not the spring state.
- Delete `swipe.ts` and its test once nothing imports them, and say what moved where.
- Every existing Play and Story assertion must still pass unchanged. If one must change, say why.

## Order and parallelism

```text
D1, D2, D3   parallel, three new files, no shared edit
D4           coordinator, new files only
D5           sequential, touches the files the others read
```

D1–D3 are deliberately small and self-contained: no existing file is edited, so three agents cannot
collide. D5 is the only task that rewrites working code, and it is done by one hand, after the
pieces it consumes already exist and are tested.
