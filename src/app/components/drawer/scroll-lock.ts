import { Component, Mount } from "@effect/ui";
import { Effect } from "effect";

export const LockPageScroll = Mount.make("LockPageScroll", {}, () =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const { scrollY } = window;
      const { style } = document.body;
      const previous = {
        position: style.position,
        top: style.top,
        left: style.left,
        right: style.right,
        width: style.width,
        overflow: style.overflow,
      };
      Object.assign(style, {
        position: "fixed",
        top: `-${scrollY}px`,
        left: "0",
        right: "0",
        width: "100%",
        overflow: "hidden",
      });
      return { previous, scrollY };
    }),
    ({ previous, scrollY }) =>
      Effect.sync(() => {
        Object.assign(document.body.style, previous);
        window.scrollTo(0, scrollY);
      })
  ).pipe(Effect.as(Component.noop))
);
