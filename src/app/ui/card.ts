import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface CardOptions {
  readonly class?: string | undefined;
  readonly size?: "default" | "sm" | undefined;
}

export interface CardPartOptions {
  readonly class?: string | undefined;
}

export const Card = <Msg>(h: Html.H<Msg>, options: CardOptions = {}) =>
  h.div
    .class(
      cn(
        "group/card bg-card text-card-foreground ring-foreground/10 flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl py-(--card-spacing) text-sm ring-1 [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
        options.class
      )
    )
    .attrs({ "data-size": options.size ?? "default", "data-slot": "card" });

export const CardHeader = <Msg>(
  h: Html.H<Msg>,
  options: CardPartOptions = {}
) =>
  h.div
    .class(
      cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        options.class
      )
    )
    .attr("data-slot", "card-header");

export const CardTitle = <Msg>(h: Html.H<Msg>, options: CardPartOptions = {}) =>
  h.div
    .class(
      cn(
        "font-heading text-base leading-snug font-medium group-data-[size=sm]/card:text-sm",
        options.class
      )
    )
    .attr("data-slot", "card-title");

export const CardDescription = <Msg>(
  h: Html.H<Msg>,
  options: CardPartOptions = {}
) =>
  h.div
    .class(cn("text-muted-foreground text-sm", options.class))
    .attr("data-slot", "card-description");

export const CardAction = <Msg>(
  h: Html.H<Msg>,
  options: CardPartOptions = {}
) =>
  h.div
    .class(
      cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        options.class
      )
    )
    .attr("data-slot", "card-action");

export const CardContent = <Msg>(
  h: Html.H<Msg>,
  options: CardPartOptions = {}
) =>
  h.div
    .class(cn("px-(--card-spacing)", options.class))
    .attr("data-slot", "card-content");

export const CardFooter = <Msg>(
  h: Html.H<Msg>,
  options: CardPartOptions = {}
) =>
  h.div
    .class(
      cn(
        "bg-muted/50 flex items-center rounded-b-xl border-t p-(--card-spacing)",
        options.class
      )
    )
    .attr("data-slot", "card-footer");
