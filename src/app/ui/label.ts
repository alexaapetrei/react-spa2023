import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface LabelOptions {
  readonly class?: string | undefined;
  readonly for?: string | undefined;
}

export const labelClass =
  "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50";

export const Label = <Msg>(h: Html.H<Msg>, options: LabelOptions = {}) =>
  h.label
    .class(cn(labelClass, options.class))
    .attr("data-slot", "label")
    .attr("for", options.for);
