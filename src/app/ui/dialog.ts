import type { View } from "@effect/ui";
import type {
  DialogDismissReason,
  DialogTriggerElement,
  DialogTriggerPress,
} from "@effect/ui-kit";
import { Dialog, DialogTrigger } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { X } from "@lucide/icons";
import { cn } from "cn";

import { buttonVariants } from "./button.ts";
import { Icon } from "./icon.ts";

type TriggerElement<Msg> = Html.Element<
  Msg,
  never,
  Html.EventsOf<"button">,
  HTMLButtonElement,
  "button"
>;

export const sheetOverlayClass =
  "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 fixed inset-0 z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs";

export const sheetContentClass =
  "bg-popover text-popover-foreground data-open:animate-in data-open:fade-in-0 data-[side=bottom]:data-open:slide-in-from-bottom-10 data-[side=left]:data-open:slide-in-from-left-10 data-[side=right]:data-open:slide-in-from-right-10 data-[side=top]:data-open:slide-in-from-top-10 data-closed:animate-out data-closed:fade-out-0 data-[side=bottom]:data-closed:slide-out-to-bottom-10 data-[side=left]:data-closed:slide-out-to-left-10 data-[side=right]:data-closed:slide-out-to-right-10 data-[side=top]:data-closed:slide-out-to-top-10 fixed z-50 flex flex-col gap-4 bg-clip-padding text-sm shadow-lg transition duration-200 ease-in-out data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm";

export const sheetHeaderClass = "flex flex-col gap-0.5 p-4";
export const sheetFooterClass = "mt-auto flex flex-col gap-2 p-4";
export const sheetTitleClass =
  "font-heading text-foreground text-base font-medium";
export const sheetDescriptionClass = "text-muted-foreground text-sm";

export interface SheetTriggerOptions<Msg> {
  readonly open: boolean;
  readonly popupId: string;
  readonly element?: DialogTriggerElement<Msg> | undefined;
  readonly onPress?: ((press: DialogTriggerPress) => NoInfer<Msg>) | undefined;
}

export const SheetTrigger = <Msg>(
  h: Html.H<Msg>,
  options: SheetTriggerOptions<Msg>
) =>
  DialogTrigger(h, {
    element: options.element,
    props: { open: options.open, popupId: options.popupId },
    onPress: options.onPress,
  });

export interface SheetOptions<Msg, C extends View.Children<Msg>> {
  readonly key?: string | undefined;
  readonly props: {
    readonly open: boolean;
    readonly id?: string | undefined;
    readonly keepMounted?: boolean | undefined;
  };
  readonly onRequestOpen: (
    triggerId: string | null
  ) => NoInfer<Msg> | undefined;
  readonly onRequestClose: (
    reason: DialogDismissReason
  ) => NoInfer<Msg> | undefined;
  readonly side?: "top" | "right" | "bottom" | "left" | undefined;
  readonly class?: string | undefined;
  readonly overlayClass?: string | undefined;
  readonly headerClass?: string | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly showCloseButton?: boolean | undefined;
  readonly trigger?: TriggerElement<Msg> | undefined;
  readonly children: C;
}

export const Sheet = <Msg, C extends View.Children<Msg>>(
  h: Html.H<Msg>,
  options: SheetOptions<Msg, C>
) => {
  const side = options.side ?? "right";
  const showCloseButton = options.showCloseButton ?? true;
  return Dialog(h, {
    key: options.key,
    props: {
      open: options.props.open,
      id: options.props.id,
      keepMounted: options.props.keepMounted,
    },
    onEmit: (event) => {
      if (event._tag === "RequestedOpen") {
        return options.onRequestOpen(event.triggerId);
      }
      if (event._tag === "RequestedClose") {
        return options.onRequestClose(event.reason);
      }
    },
    view: (dialog) => {
      const { trigger } = options;
      const portal = dialog.portal(h.div);
      return h.div.class("contents").children(
        trigger === undefined ? undefined : dialog.trigger(trigger),
        portal === undefined
          ? undefined
          : portal.children(
              dialog.backdrop(
                h.div
                  .class(cn(sheetOverlayClass, options.overlayClass))
                  .attr("data-slot", "sheet-overlay")
              ),
              dialog.viewport(h.div).children(
                dialog
                  .popup(
                    h.div
                      .attr("data-side", side)
                      .attr("data-slot", "sheet-content")
                      .class(cn(sheetContentClass, options.class))
                  )
                  .children(
                    options.title === undefined &&
                      options.description === undefined
                      ? undefined
                      : h.div
                          .class(cn(sheetHeaderClass, options.headerClass))
                          .attr("data-slot", "sheet-header")
                          .children(
                            options.title === undefined
                              ? undefined
                              : dialog
                                  .title(h.h2)
                                  .class(sheetTitleClass)
                                  .attr("data-slot", "sheet-title")
                                  .children(options.title),
                            options.description === undefined
                              ? undefined
                              : dialog
                                  .description(h.p)
                                  .class(sheetDescriptionClass)
                                  .attr("data-slot", "sheet-description")
                                  .children(options.description)
                          ),
                    options.children,
                    showCloseButton
                      ? dialog
                          .close(
                            h.button
                              .class(
                                cn(
                                  buttonVariants({
                                    variant: "ghost",
                                    size: "icon-sm",
                                  }),
                                  "absolute top-3 right-3"
                                )
                              )
                              .attr("data-slot", "sheet-close")
                          )
                          .children(
                            Icon(h, { icon: X }),
                            h.span.class("sr-only").children("Close")
                          )
                      : undefined
                  )
              )
            )
      );
    },
  });
};
