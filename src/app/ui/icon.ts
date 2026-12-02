import type { Html } from "@effect/ui/html";
import type { LucideIconData } from "@lucide/icons";

type IconNode = LucideIconData["node"][number];

type IconProps = IconNode[1];

const attribute = (props: IconProps, name: string): string => {
  const value: unknown = props[name];
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
};

const renderNode = <Msg>(h: Html.H<Msg>, node: IconNode) => {
  const [tag, raw] = node;

  switch (tag) {
    case "path": {
      return h.path.attr("d", attribute(raw, "d"));
    }
    case "circle": {
      return h.circle.attrs({
        cx: attribute(raw, "cx"),
        cy: attribute(raw, "cy"),
        r: attribute(raw, "r"),
      });
    }
    case "ellipse": {
      return h.ellipse.attrs({
        cx: attribute(raw, "cx"),
        cy: attribute(raw, "cy"),
        rx: attribute(raw, "rx"),
        ry: attribute(raw, "ry"),
      });
    }
    case "rect": {
      return h.rect.attrs({
        height: attribute(raw, "height"),
        rx: attribute(raw, "rx"),
        width: attribute(raw, "width"),
        x: attribute(raw, "x"),
        y: attribute(raw, "y"),
      });
    }
    case "line": {
      return h.line.attrs({
        x1: attribute(raw, "x1"),
        x2: attribute(raw, "x2"),
        y1: attribute(raw, "y1"),
        y2: attribute(raw, "y2"),
      });
    }
    case "polyline": {
      return h.polyline.attr("points", attribute(raw, "points"));
    }
    case "polygon": {
      return h.polygon.attr("points", attribute(raw, "points"));
    }
    default: {
      return null;
    }
  }
};

export interface IconOptions {
  readonly icon: LucideIconData;
  readonly class?: string | undefined;
  readonly strokeWidth?: number | undefined;
  readonly label?: string | undefined;
}

export const Icon = <Msg>(h: Html.H<Msg>, options: IconOptions) => {
  const { icon, label, strokeWidth = 2 } = options;
  const size = icon.width ?? icon.size ?? 24;
  const root = h.svg
    .attr("viewBox", `0 0 ${size} ${size}`)
    .attr("fill", "none")
    .attr("stroke", "currentColor")
    .attr("stroke-width", String(strokeWidth))
    .attr("stroke-linecap", "round")
    .attr("stroke-linejoin", "round");

  const sized =
    options.class === undefined ? root : root.attr("class", options.class);

  const labelled =
    label === undefined
      ? sized.attr("aria-hidden", "true")
      : sized.attr("role", "img").attr("aria-label", label);

  return labelled.children(...icon.node.map((node) => renderNode(h, node)));
};
