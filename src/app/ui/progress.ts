import { Progress as ProgressKit } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface ProgressOptions {
  readonly value: number;
  readonly class?: string | undefined;
  readonly label?: string | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
}

export const progressClass =
  "bg-muted relative flex h-1 w-full items-center overflow-x-hidden rounded-full";

export const Progress = <Msg>(h: Html.H<Msg>, options: ProgressOptions) =>
  ProgressKit(h, {
    props: { value: options.value, min: options.min, max: options.max },
    view: (progress) =>
      progress
        .root(
          h.div
            .class(cn(progressClass, options.class))
            .attr("data-slot", "progress")
        )
        .attr("aria-label", options.label)
        .children(
          progress
            .track(
              h.div
                .class("relative h-full w-full")
                .attr("data-slot", "progress-track")
            )
            .children(
              progress.indicator(
                h.div
                  .class("bg-foreground size-full transition-all")
                  .attr("data-slot", "progress-indicator")
              )
            )
        ),
  });
