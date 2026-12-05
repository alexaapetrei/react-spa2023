import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export const imageContainerClass = "relative";

export const imageClass =
  "max-w-full rounded-lg shadow-md transition-opacity duration-300";

export const imagePlaceholderClass =
  "bg-muted absolute inset-0 animate-pulse rounded-lg";

const storedImageFrame = {
  aspectRatio: "16 / 9",
  display: "block",
  objectFit: "contain",
  width: "100%",
} as const;

export interface ImageOptions {
  readonly src: string;
  readonly alt: string;
  readonly class?: string | undefined;
  readonly containerClass?: string | undefined;
  readonly loaded?: boolean | undefined;
}

export const Image = <Msg>(h: Html.H<Msg>, options: ImageOptions) => {
  const loaded = options.loaded ?? true;
  return h.div
    .class(cn(imageContainerClass, options.containerClass))
    .children(
      loaded ? undefined : h.div.class(imagePlaceholderClass),
      h.img
        .class(
          cn(imageClass, loaded ? "opacity-100" : "opacity-0", options.class)
        )
        .attrs({ alt: options.alt, src: options.src })
    );
};

export interface StoredImageOptions {
  readonly src: string | undefined;
  readonly alt?: string | undefined;
  readonly class?: string | undefined;
}

export const StoredImage = <Msg>(h: Html.H<Msg>, options: StoredImageOptions) =>
  options.src === undefined
    ? undefined
    : h.img
        .class(cn(options.class))
        .style(storedImageFrame)
        .attrs({
          alt: options.alt ?? "",
          src: options.src,
          loading: "lazy",
          decoding: "async",
        });

export interface StoredImagePlaceholderOptions {
  readonly class?: string | undefined;
}

export const StoredImagePlaceholder = <Msg>(
  h: Html.H<Msg>,
  options: StoredImagePlaceholderOptions
) =>
  h.span
    .class(cn(options.class))
    .style(storedImageFrame)
    .attr("aria-hidden", "true");
