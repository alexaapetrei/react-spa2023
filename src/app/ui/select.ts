import type { ButtonElement, SelectItem, SelectProps } from "@effect/ui-kit";
import { Select as SelectKit } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { Check, ChevronDown, ChevronUp } from "@lucide/icons";
import { cn } from "cn";

import { Icon } from "./icon.ts";

export const selectTriggerClass =
  "border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 flex w-fit items-center justify-between gap-1.5 rounded-lg border bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export const selectContentClass =
  "bg-popover text-popover-foreground ring-foreground/10 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 relative z-50 max-h-(--radix-select-content-available-height) min-w-36 origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg shadow-md ring-1 duration-100";

export const selectItemClass =
  "focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2";

export const selectLabelClass = "text-muted-foreground px-1.5 py-1 text-xs";

export const selectSeparatorClass =
  "bg-border pointer-events-none -mx-1 my-1 h-px";

const positionerClass = "m-0 border-0 bg-transparent p-0 outline-none";
const backdropClass = "fixed inset-0";

const scrollButtonClass =
  "bg-popover z-10 flex cursor-default items-center justify-center py-1 [&_svg:not([class*='size-'])]:size-4";

export interface SelectOption<V extends string = string> {
  readonly value: V;
  readonly label: string;
  readonly disabled?: boolean | undefined;
}

export interface SelectOptions<Msg, V extends string = string> {
  readonly key?: string | undefined;
  readonly element?: ButtonElement<Msg> | undefined;
  readonly props: Omit<SelectProps<V>, "items"> & {
    readonly items: readonly SelectOption<V>[];
  };
  readonly onRequestOpen: () => NoInfer<Msg> | undefined;
  readonly onRequestClose: () => NoInfer<Msg> | undefined;
  readonly onPicked: (value: V) => NoInfer<Msg> | undefined;
  readonly label?: string | undefined;
  readonly size?: "sm" | "default" | undefined;
  readonly class?: string | undefined;
  readonly contentClass?: string | undefined;
  readonly itemClass?: string | undefined;
}

export const Select = <Msg, V extends string = string>(
  h: Html.H<Msg>,
  options: SelectOptions<Msg, V>
) => {
  const size = options.size ?? "default";
  const itemClass = cn(selectItemClass, options.itemClass);
  return SelectKit(h, {
    key: options.key,
    props: {
      ...options.props,
      items: options.props.items.map((option): SelectItem<V> => ({
        value: option.value,
        label: option.label,
        disabled: option.disabled,
      })),
    },
    onEmit: (event) => {
      if (event._tag === "RequestedOpen") {
        return options.onRequestOpen();
      }
      if (event._tag === "RequestedClose") {
        return options.onRequestClose();
      }
      if (event._tag === "Picked") {
        return options.onPicked(event.value as V);
      }
    },
    view: (select) => {
      const trigger = select
        .trigger(
          (options.element ?? h.button)
            .class(cn(selectTriggerClass, options.class))
            .attr("data-size", size)
            .attr("data-slot", "select-trigger")
            .attr(
              "aria-label",
              options.element === undefined ? options.label : undefined
            )
        )
        .children(
          select.value(h.span.attr("data-slot", "select-value")),
          select
            .icon(h.span.attr("data-slot", "select-icon"))
            .children(Icon(h, { icon: ChevronDown }))
        );
      const positioner = select.positioner(
        h.div.class(positionerClass).attr("data-slot", "select-positioner")
      );
      return h.div.class("contents").children(
        trigger,
        select.backdrop(
          h.div.class(backdropClass).attr("data-slot", "select-backdrop")
        ),
        positioner?.children(
          select
            .popup(
              h.div
                .class(cn(selectContentClass, options.contentClass))
                .attr("data-slot", "select-content")
            )
            .children(
              select
                .scrollUpArrow({
                  element: h.div
                    .class(scrollButtonClass)
                    .attr("data-slot", "select-scroll-up-button"),
                  keepMounted: true,
                })
                ?.children(Icon(h, { icon: ChevronUp })),
              select
                .group({
                  element: h.div
                    .class("scroll-my-1 p-1")
                    .attr("data-slot", "select-group"),
                  group: "items",
                })
                .children(
                  options.props.items.map((option) =>
                    select
                      .item({
                        element: h.div
                          .class(itemClass)
                          .attr("data-slot", "select-item"),
                        value: option.value,
                      })
                      .children(
                        select
                          .itemIndicator({
                            element: h.span
                              .class(
                                "pointer-events-none absolute right-2 flex size-4 items-center justify-center"
                              )
                              .attr("data-slot", "select-item-indicator"),
                            value: option.value,
                          })
                          ?.children(Icon(h, { icon: Check })),
                        select
                          .itemText(h.div.attr("data-slot", "select-item-text"))
                          .children(option.label)
                      )
                  )
                ),
              select
                .scrollDownArrow({
                  element: h.div
                    .class(scrollButtonClass)
                    .attr("data-slot", "select-scroll-down-button"),
                  keepMounted: true,
                })
                ?.children(Icon(h, { icon: ChevronDown }))
            )
        )
      );
    },
  });
};
