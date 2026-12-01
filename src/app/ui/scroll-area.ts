import type { View } from "@effect/ui";
import { ScrollArea as ScrollAreaKit } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export const scrollAreaViewportClass =
  "focus-visible:ring-ring/50 size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:outline-1";

export const scrollAreaScrollbarClass =
  "flex touch-none p-px transition-colors select-none data-horizontal:h-2.5 data-horizontal:flex-col data-horizontal:border-t data-horizontal:border-t-transparent data-vertical:h-full data-vertical:w-2.5 data-vertical:border-l data-vertical:border-l-transparent";

export const scrollAreaThumbClass = "bg-border relative flex-1 rounded-full";

export interface ScrollAreaOptions<Msg, C extends View.Children<Msg>> {
  readonly key?: string | undefined;
  readonly class?: string | undefined;
  readonly viewportClass?: string | undefined;
  readonly children: C;
}

export const ScrollArea = <Msg, C extends View.Children<Msg>>(
  h: Html.H<Msg>,
  options: ScrollAreaOptions<Msg, C>
) =>
  ScrollAreaKit(h, {
    key: options.key,
    props: {},
    view: (scrollArea) =>
      scrollArea
        .root(
          h.div
            .class(cn("relative", options.class))
            .attr("data-slot", "scroll-area")
        )
        .children(
          scrollArea
            .viewport(
              h.div
                .class(cn(scrollAreaViewportClass, options.viewportClass))
                .attr("data-slot", "scroll-area-viewport")
            )
            .children(
              scrollArea
                .content(h.div.attr("data-slot", "scroll-area-content"))
                .children(options.children)
            ),
          scrollArea.scrollbar({
            element: h.div
              .class(scrollAreaScrollbarClass)
              .attr("data-slot", "scroll-area-scrollbar"),
            orientation: "vertical",
            keepMounted: true,
            thumb: h.div
              .class(scrollAreaThumbClass)
              .attr("data-slot", "scroll-area-thumb"),
          }),
          scrollArea.corner(h.div)
        ),
  });
