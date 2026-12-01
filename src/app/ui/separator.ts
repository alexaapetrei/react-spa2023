import { Separator as SeparatorKit } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface SeparatorOptions {
  readonly class?: string | undefined;
  readonly orientation?: "horizontal" | "vertical" | undefined;
  readonly decorative?: boolean | undefined;
}

export const Separator = <Msg>(
  h: Html.H<Msg>,
  options: SeparatorOptions = {}
) => {
  const decorative = options.decorative ?? true;
  return SeparatorKit(h, {
    props: { orientation: options.orientation },
  })
    .attrs({
      "data-slot": "separator",
      "data-orientation": options.orientation ?? "horizontal",
      role: decorative ? "none" : undefined,
    })
    .class(
      cn(
        "bg-border shrink-0 data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch",
        options.class
      )
    );
};
