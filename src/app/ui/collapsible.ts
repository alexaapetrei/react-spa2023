import type { View } from "@effect/ui";
import { Collapsible as CollapsibleKit } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface CollapsibleOptions<
  Msg,
  C1 extends View.Children<Msg>,
  C2 extends View.Children<Msg>,
> {
  readonly key?: string | undefined;
  readonly props: {
    readonly open: boolean;
    readonly disabled?: boolean | undefined;
  };
  readonly onToggled: (open: boolean) => NoInfer<Msg> | undefined;
  readonly class?: string | undefined;
  readonly triggerClass?: string | undefined;
  readonly contentClass?: string | undefined;
  readonly trigger: C1;
  readonly children: C2;
}

export const Collapsible = <
  Msg,
  C1 extends View.Children<Msg>,
  C2 extends View.Children<Msg>,
>(
  h: Html.H<Msg>,
  options: CollapsibleOptions<Msg, C1, C2>
) =>
  CollapsibleKit(h, {
    key: options.key,
    props: {
      open: options.props.open,
      disabled: options.props.disabled,
    },
    onEmit: (event) => {
      if (event._tag === "Toggled") {
        return options.onToggled(event.open);
      }
    },
    view: (collapsible) => {
      const panel = collapsible.panel(
        h.div
          .class(cn(options.contentClass))
          .attr("data-slot", "collapsible-content")
      );
      const content =
        panel === undefined ? [] : [panel.children(options.children)];
      return collapsible
        .root(h.div.class(cn(options.class)).attr("data-slot", "collapsible"))
        .children(
          collapsible
            .trigger(
              h.button
                .class(cn(options.triggerClass))
                .attr("data-slot", "collapsible-trigger")
            )
            .children(options.trigger),
          ...content
        );
    },
  });
