import type { Html } from "@effect/ui/html";
import { ChevronDown } from "@lucide/icons";
import { cn } from "cn";

import { Icon } from "./icon.ts";

export const selectClass =
  "border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 h-8 w-full min-w-0 cursor-pointer appearance-none rounded-lg border bg-transparent py-1 pr-8 pl-2.5 text-sm transition-colors outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3";

export interface SelectOption<V extends string = string> {
  readonly value: V;
  readonly label: string;
  readonly disabled?: boolean | undefined;
}

export interface SelectOptions<Msg, V extends string = string> {
  readonly key?: string | undefined;
  readonly element: Html.Element<
    Msg,
    never,
    Html.EventsOf<"select">,
    HTMLSelectElement,
    "select"
  >;
  readonly value: V;
  readonly items: readonly SelectOption<V>[];
  readonly onSelect: (value: V) => NoInfer<Msg> | undefined;
  readonly label?: string | undefined;
  readonly class?: string | undefined;
}

export const Select = <Msg, V extends string = string>(
  h: Html.H<Msg>,
  options: SelectOptions<Msg, V>
) =>
  h.div.class("relative").children(
    options.element
      .class(cn(selectClass, options.class))
      .attr("data-slot", "select")
      .attr("aria-label", options.label)
      .value(options.value)
      .on("change", ({ value }) => {
        const picked = options.items.find((item) => item.value === value);
        return picked === undefined
          ? undefined
          : options.onSelect(picked.value);
      })
      .children(
        options.items.map((option) =>
          h.option
            .key(option.value)
            .attr("value", option.value)
            .attr("disabled", option.disabled === true ? "" : undefined)
            .children(option.label)
        )
      ),
    Icon(h, {
      icon: ChevronDown,
      class:
        "pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2",
    })
  );
