import type { View } from "@effect/ui";
import {
  Tooltip as TooltipKit,
  TooltipProvider as TooltipProviderKit,
} from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { cn } from "cn";

type TriggerElement<Msg> = Html.Element<
  Msg,
  never,
  Html.EventsOf<"button">,
  HTMLButtonElement,
  "button"
>;

export const tooltipContentClass =
  "bg-foreground text-background data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-in-95 z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-md px-3 py-1.5 text-xs has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm";

export const tooltipArrowClass =
  "bg-foreground fill-foreground z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px]";

const positionerClass = "m-0 border-0 bg-transparent p-0 outline-none";

export interface TooltipProviderOptions<Msg, C extends View.Children<Msg>> {
  readonly key?: string | undefined;
  readonly timeout?: number | undefined;
  readonly class?: string | undefined;
  readonly children: C;
}

export const TooltipProvider = <Msg, C extends View.Children<Msg>>(
  h: Html.H<Msg>,
  options: TooltipProviderOptions<Msg, C>
) =>
  TooltipProviderKit(h, {
    key: options.key,
    props: { timeout: options.timeout },
    view: () => h.div.class(cn(options.class)).children(options.children),
  });

export interface TooltipOptions<Msg, C extends View.Children<Msg>> {
  readonly key?: string | undefined;
  readonly props: {
    readonly open: boolean;
    readonly delay?: number | undefined;
    readonly closeDelay?: number | undefined;
    readonly disabled?: boolean | undefined;
  };
  readonly onRequestOpen: () => NoInfer<Msg> | undefined;
  readonly onRequestClose: () => NoInfer<Msg> | undefined;
  readonly trigger: TriggerElement<Msg>;
  readonly describesTrigger?: boolean | undefined;
  readonly class?: string | undefined;
  readonly arrowClass?: string | undefined;
  readonly children: C;
}

export const Tooltip = <Msg, C extends View.Children<Msg>>(
  h: Html.H<Msg>,
  options: TooltipOptions<Msg, C>
) =>
  TooltipKit(h, {
    key: options.key,
    props: {
      open: options.props.open,
      delay: options.props.delay,
      closeDelay: options.props.closeDelay,
      disabled: options.props.disabled,
      describesTrigger: options.describesTrigger ?? true,
    },
    onEmit: {
      RequestedOpen: () => options.onRequestOpen(),
      RequestedClose: () => options.onRequestClose(),
    },
    view: (tooltip) =>
      h.div
        .class("contents")
        .children(
          tooltip.trigger(options.trigger),
          tooltip
            .positioner(
              h.div
                .class(positionerClass)
                .attr("data-slot", "tooltip-positioner")
            )
            .children(
              tooltip
                .popup(
                  h.div
                    .class(cn(tooltipContentClass, options.class))
                    .attr("data-slot", "tooltip-content")
                )
                .children(
                  options.children,
                  tooltip.arrow(
                    h.div
                      .class(cn(tooltipArrowClass, options.arrowClass))
                      .attr("data-slot", "tooltip-arrow")
                  )
                )
            )
        ),
  });
