import type { Html } from "@effect/ui/html";
import { ChevronRight, MoreHorizontal } from "@lucide/icons";
import { cn } from "cn";

import { Icon } from "./icon.ts";

export interface BreadcrumbPartOptions {
  readonly class?: string | undefined;
}

export const Breadcrumb = <Msg>(
  h: Html.H<Msg>,
  options: BreadcrumbPartOptions = {}
) =>
  h.nav
    .class(cn(options.class))
    .attrs({ "aria-label": "breadcrumb", "data-slot": "breadcrumb" });

export const BreadcrumbList = <Msg>(
  h: Html.H<Msg>,
  options: BreadcrumbPartOptions = {}
) =>
  h.ol
    .class(
      cn(
        "text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm wrap-break-word",
        options.class
      )
    )
    .attr("data-slot", "breadcrumb-list");

export const BreadcrumbItem = <Msg>(
  h: Html.H<Msg>,
  options: BreadcrumbPartOptions = {}
) =>
  h.li
    .class(cn("inline-flex items-center gap-1", options.class))
    .attr("data-slot", "breadcrumb-item");

export interface BreadcrumbLinkOptions<Msg> {
  readonly element?: Html.H<Msg>["a"] | undefined;
  readonly class?: string | undefined;
  readonly href?: string | undefined;
}

export const BreadcrumbLink = <Msg>(
  h: Html.H<Msg>,
  options: BreadcrumbLinkOptions<Msg> = {}
) => {
  const element = options.element ?? h.a;
  return element
    .class(cn("hover:text-foreground transition-colors", options.class))
    .attr("data-slot", "breadcrumb-link")
    .attr("href", options.href);
};

export const BreadcrumbPage = <Msg>(
  h: Html.H<Msg>,
  options: BreadcrumbPartOptions = {}
) =>
  h.a
    .attrs({
      "aria-current": "page",
      "aria-disabled": "true",
      "data-slot": "breadcrumb-page",
    })
    .class(cn("text-foreground font-normal", options.class));

export interface BreadcrumbSeparatorOptions {
  readonly class?: string | undefined;
}

export const BreadcrumbSeparator = <Msg>(
  h: Html.H<Msg>,
  options: BreadcrumbSeparatorOptions = {}
) =>
  h.li
    .attrs({
      "aria-hidden": "true",
      "data-slot": "breadcrumb-separator",
      role: "presentation",
    })
    .class(cn("[&>svg]:size-3.5", options.class));

export const BreadcrumbSeparatorIcon = <Msg>(h: Html.H<Msg>) =>
  Icon(h, { icon: ChevronRight });

export const BreadcrumbEllipsis = <Msg>(
  h: Html.H<Msg>,
  options: BreadcrumbPartOptions = {}
) =>
  h.span
    .attrs({
      "aria-hidden": "true",
      "data-slot": "breadcrumb-ellipsis",
      role: "presentation",
    })
    .class(
      cn(
        "flex size-5 items-center justify-center [&>svg]:size-4",
        options.class
      )
    )
    .children(
      Icon(h, { icon: MoreHorizontal }),
      h.span.class("sr-only").children("More")
    );
