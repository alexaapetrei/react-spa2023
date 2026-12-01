import type { MenuItem, MenuProps } from "@effect/ui-kit";
import { Menu as MenuKit } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { Check } from "@lucide/icons";
import { cn } from "cn";

import { Icon } from "./icon.ts";

type TriggerElement<Msg> = Html.Element<
  Msg,
  never,
  Html.EventsOf<"button">,
  HTMLButtonElement,
  "button"
>;

export const dropdownMenuContentClass =
  "bg-popover text-popover-foreground ring-foreground/10 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 z-50 max-h-(--radix-dropdown-menu-content-available-height) w-(--radix-dropdown-menu-trigger-width) min-w-32 origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg p-1 shadow-md ring-1 duration-100 data-[state=closed]:overflow-hidden";

export const dropdownMenuItemClass =
  "group/dropdown-menu-item focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-[variant=destructive]:*:[svg]:text-destructive relative flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export const dropdownMenuCheckItemClass =
  "focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export const dropdownMenuLabelClass =
  "text-muted-foreground px-1.5 py-1 text-xs font-medium data-inset:pl-7";

export const dropdownMenuSeparatorClass = "bg-border -mx-1 my-1 h-px";

export const dropdownMenuShortcutClass =
  "text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground ml-auto text-xs tracking-widest";

const positionerClass = "m-0 border-0 bg-transparent p-0 outline-none";
const backdropClass = "fixed inset-0";

export interface MenuAction {
  readonly value: string;
  readonly label: string;
  readonly kind?: "item" | "radio" | "checkbox" | undefined;
  readonly checked?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

export interface DropdownMenuOptions<Msg> {
  readonly key?: string | undefined;
  readonly props: Omit<MenuProps, "items"> & {
    readonly items: readonly MenuAction[];
  };
  readonly onRequestOpen: (press: {
    readonly triggerId: string | null;
    readonly reason: string;
  }) => NoInfer<Msg> | undefined;
  readonly onRequestClose: () => NoInfer<Msg> | undefined;
  readonly onPicked: (
    value: string,
    checked: boolean | undefined
  ) => NoInfer<Msg> | undefined;
  readonly trigger: TriggerElement<Msg>;
  readonly triggerClass?: string | undefined;
  readonly class?: string | undefined;
  readonly itemClass?: string | undefined;
}

export const DropdownMenu = <Msg>(
  h: Html.H<Msg>,
  options: DropdownMenuOptions<Msg>
) => {
  const itemClass = cn(dropdownMenuItemClass, options.itemClass);
  const checkItemClass = cn(dropdownMenuCheckItemClass, options.itemClass);
  return MenuKit(h, {
    key: options.key,
    props: {
      ...options.props,
      items: options.props.items.map((item): MenuItem => ({
        value: item.value,
        label: item.label,
        disabled: item.disabled,
        checked: item.checked,
      })),
    },
    onEmit: (event) => {
      if (event._tag === "RequestedOpen") {
        return options.onRequestOpen({
          reason: event.reason,
          triggerId: event.triggerId,
        });
      }
      if (event._tag === "RequestedClose") {
        return options.onRequestClose();
      }
      if (event._tag === "Picked") {
        return options.onPicked(event.value, event.checked);
      }
    },
    view: (menu) => {
      const trigger = menu
        .trigger({ element: options.trigger })
        .class(cn(options.triggerClass));
      const positioner = menu.positioner(
        h.div
          .class(positionerClass)
          .attr("data-slot", "dropdown-menu-positioner")
      );
      const items = options.props.items.map((item) => {
        const kind = item.kind ?? "item";
        const indicator =
          kind === "item"
            ? undefined
            : h.span
                .class(
                  "pointer-events-none absolute right-2 flex items-center justify-center"
                )
                .attr("data-slot", `dropdown-menu-${kind}-item-indicator`)
                .children(
                  (kind === "radio"
                    ? menu.radioItemIndicator({
                        element: h.span,
                        value: item.value,
                      })
                    : menu.checkboxItemIndicator({
                        element: h.span,
                        value: item.value,
                      })
                  )?.children(Icon(h, { icon: Check }))
                );
        const element = () =>
          h.div.class(kind === "item" ? itemClass : checkItemClass).attrs({
            "data-slot": `dropdown-menu-${kind}-item`,
            "data-value": item.value,
          });
        let entry = menu.item({ element: element(), value: item.value });
        if (kind === "radio") {
          entry = menu.radioItem({ element: element(), value: item.value });
        } else if (kind === "checkbox") {
          entry = menu.checkboxItem({ element: element(), value: item.value });
        }
        return entry.children(indicator, item.label);
      });
      const group =
        options.props.items.some((item) => item.kind === "radio") === true
          ? menu
              .radioGroup(
                h.div
                  .attr("data-slot", "dropdown-menu-radio-group")
                  .attr("role", "group")
              )
              .children(items)
          : undefined;
      return h.div
        .class("contents")
        .children(
          trigger,
          menu.backdrop(
            h.div
              .class(backdropClass)
              .attr("data-slot", "dropdown-menu-backdrop")
          ),
          positioner?.children(
            menu
              .popup(
                h.div
                  .class(cn(dropdownMenuContentClass, options.class))
                  .attr("data-slot", "dropdown-menu-content")
              )
              .children(group ?? items)
          )
        );
    },
  });
};
