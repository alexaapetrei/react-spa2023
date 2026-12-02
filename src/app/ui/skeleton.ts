import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface SkeletonOptions {
  readonly class?: string | undefined;
}

export const Skeleton = <Msg>(h: Html.H<Msg>, options: SkeletonOptions = {}) =>
  h.div
    .class(cn("bg-muted animate-pulse rounded-md", options.class))
    .attr("data-slot", "skeleton");
