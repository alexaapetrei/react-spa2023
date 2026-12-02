import type { Subscription } from "@effect/ui";
import { HtmlSubscription } from "@effect/ui/html";
import type { Html } from "@effect/ui/html";

declare module "@effect/ui/html/HtmlSubscription" {
  interface WindowEvents {
    readonly pointermove: Html.PointerPayload;
    readonly pointerup: Html.PointerPayload;
    readonly pointercancel: Html.PointerPayload;
  }
}

export interface PointerSample {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

export interface DragHandlers<Msg> {
  readonly move: (sample: PointerSample) => Msg;
  readonly end: (sample: PointerSample) => Msg;
  readonly cancel: (pointerId: number) => Msg;
}

type PointerPayload = HtmlSubscription.GlobalPayload<Html.PointerPayload>;

const sampleOf = ({ pointerId, x, y }: PointerPayload): PointerSample => ({
  pointerId,
  x,
  y,
  t: Date.now(),
});

export const dragSubscriptions = <Msg>(
  handlers: DragHandlers<Msg>
): readonly Subscription.Subscription<Msg>[] => [
  HtmlSubscription.onWindow("pointermove", (payload) =>
    handlers.move(sampleOf(payload))
  ),
  HtmlSubscription.onWindow("pointerup", (payload) =>
    handlers.end(sampleOf(payload))
  ),
  HtmlSubscription.onWindow("pointercancel", ({ pointerId }) =>
    handlers.cancel(pointerId)
  ),
];
