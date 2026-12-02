import type { View } from "@effect/ui";
import type { DialogDismissReason } from "@effect/ui-kit";
import { Dialog } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { X } from "@lucide/icons";
import { cn } from "cn";

import { buttonVariants } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";

const noMessage = (): undefined => undefined;

const backdropClass =
  "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 fixed inset-0 z-50 bg-black/50";
const viewportClass = "fixed inset-0 z-50 flex items-center justify-center p-4";
const popupClass = "bg-background relative rounded-xl border p-5 shadow-lg";
const titleClass = "text-lg font-semibold";
const descriptionClass = "text-muted-foreground mt-1 text-sm";
const closeClass = "absolute top-3 right-3";

export interface ModalOptions<Msg, C extends View.Input<Msg>> {
  readonly key?: string | undefined;
  readonly props: {
    readonly open: boolean;
    readonly id?: string | undefined;
  };
  readonly onRequestClose: (
    reason: DialogDismissReason
  ) => NoInfer<Msg> | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly hideHeader?: boolean | undefined;
  readonly wide?: boolean | undefined;
  readonly closeLabel: string;
  readonly class?: string | undefined;
  readonly children: C;
}

export const Modal = <Msg, C extends View.Input<Msg>>(
  h: Html.H<Msg>,
  options: ModalOptions<Msg, C>
) => {
  const headerClass = options.hideHeader === true ? "sr-only" : undefined;
  return Dialog(h, {
    key: options.key,
    props: { open: options.props.open, id: options.props.id },
    onEmit: {
      RequestedOpen: noMessage,
      RequestedClose: ({ reason }) => options.onRequestClose(reason),
      Settled: noMessage,
    },
    view: (dialog) => {
      const portal = dialog.portal(h.div);
      return h.div.class("contents").children(
        portal?.children(
          dialog.backdrop(h.div.class(backdropClass)),
          dialog.viewport(h.div.class(viewportClass)).children(
            dialog
              .popup(
                h.div
                  .class(
                    cn(
                      popupClass,
                      "w-full",
                      options.wide === true ? "max-w-[36rem]" : "max-w-sm",
                      options.class
                    )
                  )
                  .attr("data-slot", "modal")
              )
              .children(
                dialog
                  .title(h.h2)
                  .class(cn(titleClass, headerClass))
                  .children(options.title),
                options.description === undefined
                  ? undefined
                  : dialog
                      .description(h.p)
                      .class(cn(descriptionClass, headerClass))
                      .children(options.description),
                options.children,
                dialog
                  .close(
                    h.button
                      .class(
                        cn(
                          buttonVariants({ variant: "ghost", size: "icon-sm" }),
                          closeClass
                        )
                      )
                      .attr("type", "button")
                      .attr("aria-label", options.closeLabel)
                  )
                  .children(Icon(h, { icon: X }))
              )
          )
        )
      );
    },
  });
};
