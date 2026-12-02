import { AlertDialog } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import type { LucideIconData } from "@lucide/icons";
import { cn } from "cn";

import { Button, buttonVariants } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";

const noMessage = (): undefined => undefined;

const backdropClass =
  "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 fixed inset-0 z-50 bg-black/50";
const viewportClass = "fixed inset-0 z-50 flex items-center justify-center p-4";
const popupClass =
  "bg-background relative w-full max-w-sm rounded-xl border p-5 shadow-lg";
const titleClass = "text-lg font-semibold";
const descriptionClass = "text-muted-foreground mt-1 text-sm";
const footerClass = "mt-4 flex justify-end gap-2";

export interface ConfirmDialogOptions<Msg> {
  readonly key?: string | undefined;
  readonly open: boolean;
  readonly title: string;
  readonly description?: string | undefined;
  readonly cancelLabel: string;
  readonly confirmLabel: string;
  readonly confirmIcon?: LucideIconData | undefined;
  readonly destructive?: boolean | undefined;
  readonly onConfirm: NoInfer<Msg>;
  readonly onClose: NoInfer<Msg>;
}

export const ConfirmDialog = <Msg>(
  h: Html.H<Msg>,
  options: ConfirmDialogOptions<Msg>
) =>
  AlertDialog(h, {
    key: options.key,
    props: { open: options.open },
    onEmit: {
      RequestedOpen: noMessage,
      RequestedClose: () => options.onClose,
      Settled: noMessage,
    },
    view: (alertDialog) => {
      const portal = alertDialog.portal(h.div);
      return h.div.class("contents").children(
        portal?.children(
          alertDialog.backdrop(h.div.class(backdropClass)),
          alertDialog.viewport(h.div.class(viewportClass)).children(
            alertDialog
              .popup(
                h.div.class(cn(popupClass)).attr("data-slot", "confirm-dialog")
              )
              .children(
                alertDialog
                  .title(h.h2)
                  .class(titleClass)
                  .children(options.title),
                options.description === undefined
                  ? undefined
                  : alertDialog
                      .description(h.p)
                      .class(descriptionClass)
                      .children(options.description),
                h.div.class(footerClass).children(
                  alertDialog
                    .initialFocus(alertDialog.close(h.button))
                    .class(buttonVariants({ variant: "outline" }))
                    .attr("type", "button")
                    .children(options.cancelLabel),
                  Button(h, {
                    variant:
                      options.destructive === true ? "destructive" : "default",
                    onPress: options.onConfirm,
                  }).children(
                    options.confirmIcon === undefined
                      ? undefined
                      : Icon(h, {
                          icon: options.confirmIcon,
                          class: "mr-2 h-4 w-4",
                        }),
                    options.confirmLabel
                  )
                )
              )
          )
        )
      );
    },
  });
