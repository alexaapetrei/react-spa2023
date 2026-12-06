import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface TooltipOptions {
  readonly label: string;
  readonly side?: "right" | "bottom" | undefined;
  readonly class?: string | undefined;
}

const bubbleSide = {
  right: "top-1/2 left-full ml-2 -translate-y-1/2",
  bottom: "top-full left-0 mt-2",
} as const;

export const Tooltip: <Msg>(
  h: Html.H<Msg>,
  options: TooltipOptions
) => Html.Element<
  Msg,
  never,
  Html.EventsOf<"span">,
  HTMLSpanElement,
  "span"
> = (h, options) => {
  const side = options.side ?? "right";
  return h.span
    .class("group/tooltip relative inline-flex")
    .attr("data-slot", "tooltip")
    .children(
      h.span
        .class(
          cn(
            "bg-popover text-popover-foreground border-border pointer-events-none invisible absolute z-50 w-max max-w-[calc(100vw-5rem)] rounded-md border px-2 py-1 text-xs opacity-0 shadow-md transition-[opacity,visibility] duration-150 group-focus-within/tooltip:visible group-focus-within/tooltip:opacity-100 group-hover/tooltip:visible group-hover/tooltip:opacity-100 motion-reduce:transition-none",
            bubbleSide[side],
            options.class
          )
        )
        .attrs({
          "aria-hidden": "true",
          "data-side": side,
          "data-slot": "tooltip-label",
        })
        .children(options.label)
    );
};
