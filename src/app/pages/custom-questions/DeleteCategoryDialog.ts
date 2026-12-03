import { AlertDialog } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { cn } from "cn";

import { translate } from "@/app/services/i18n.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import type { CategoryDeleteCounts } from "@/lib/db/category-delete";
import type { Language } from "@/lib/db/types";

const SLIDE_MAX = 100;

const noMessage = (): undefined => undefined;

const backdropClass =
  "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 fixed inset-0 z-50 bg-black/50";
const viewportClass = "fixed inset-0 z-50 flex items-center justify-center p-4";
const popupClass =
  "bg-background relative w-full max-w-sm rounded-xl border p-5 shadow-lg";
const titleClass = "text-lg font-semibold";
const descriptionClass = "text-muted-foreground mt-1 space-y-2 text-sm";
const countListClass = "flex flex-col gap-1";
const footerClass = "mt-4 flex justify-end gap-2";

export const isEmptyCategory = (counts: CategoryDeleteCounts): boolean =>
  counts.questions === 0 && counts.answered === 0 && counts.attempts === 0;

export interface DeleteCategoryDialogOptions<Msg> {
  readonly key?: string | undefined;
  readonly open: boolean;
  readonly language: Language;
  readonly categoryLabel: string;
  readonly counts: CategoryDeleteCounts;
  readonly slideValue: number;
  readonly armed: boolean;
  readonly error: boolean;
  readonly onSlide: (value: number) => Msg;
  readonly onRelease: (value: number) => Msg;
  readonly onConfirm: NoInfer<Msg>;
  readonly onClose: NoInfer<Msg>;
}

const countRow = <Msg>(h: Html.H<Msg>, label: string, count: number) =>
  h.span
    .class("flex items-center justify-between gap-4")
    .children(
      h.span.children(label),
      h.span
        .class("text-foreground font-medium tabular-nums")
        .children(String(count))
    );

export const DeleteCategoryDialog = <Msg>(
  h: Html.H<Msg>,
  options: DeleteCategoryDialogOptions<Msg>
) => {
  const { language, counts } = options;
  const t = (key: string, vars?: Record<string, string>): string =>
    translate(language, key, vars);
  const empty = isEmptyCategory(counts);
  const canDelete = empty || options.armed;
  const rangeValue = options.armed ? SLIDE_MAX : options.slideValue;

  return AlertDialog(h, {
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
                h.div
                  .class(cn(popupClass))
                  .attr("data-slot", "delete-category-dialog")
              )
              .children(
                alertDialog
                  .title(h.h2)
                  .class(titleClass)
                  .children(
                    t("categories.deleteTitle", {
                      name: options.categoryLabel,
                    })
                  ),
                alertDialog
                  .description(h.p)
                  .class(descriptionClass)
                  .children(
                    empty
                      ? t("categories.deleteEmpty")
                      : h.span
                          .class(countListClass)
                          .children(
                            countRow(
                              h,
                              t("categories.deleteQuestions"),
                              counts.questions
                            ),
                            countRow(
                              h,
                              t("categories.deleteAnswered"),
                              counts.answered
                            ),
                            countRow(
                              h,
                              t("categories.deleteAttempts"),
                              counts.attempts
                            ),
                            h.span
                              .class("mt-2 block")
                              .children(t("categories.deletePermanent"))
                          )
                  ),
                empty
                  ? undefined
                  : h.div.class("mt-3 space-y-1").children(
                      h.label.class("flex flex-col gap-2 text-sm").children(
                        h.span.children(t("categories.slideHint")),
                        h.input
                          .class("accent-destructive w-full")
                          .attr("type", "range")
                          .attr("min", "0")
                          .attr("max", String(SLIDE_MAX))
                          .attr("step", "1")
                          .attr("aria-label", t("categories.slideLabel"))
                          .value(String(rangeValue))
                          .on("input", ({ value }) =>
                            options.onSlide(Number(value))
                          )
                          .on("change", ({ value }) =>
                            options.onRelease(Number(value))
                          )
                          .on("keydown", ({ key }) =>
                            key === "End"
                              ? options.onSlide(SLIDE_MAX)
                              : undefined
                          )
                      )
                    ),
                options.error
                  ? h.p
                      .class("text-destructive mt-3 text-sm")
                      .attr("role", "alert")
                      .children(t("categories.deleteFailed"))
                  : undefined,
                h.div.class(footerClass).children(
                  alertDialog
                    .initialFocus(alertDialog.close(h.button))
                    .class(buttonVariants({ variant: "outline" }))
                    .attr("type", "button")
                    .children(t("common.cancel")),
                  Button(h, {
                    variant: "destructive",
                    props: { disabled: !canDelete },
                    onPress: options.onConfirm,
                  }).children(t("categories.deleteConfirm"))
                )
              )
          )
        )
      );
    },
  });
};
