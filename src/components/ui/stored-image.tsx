import type { ComponentProps } from "react";

import { useMediaUrl } from "@/hooks/use-media-url";
import type { MediaId } from "@/lib/db/types";

type MediaImageProps = Omit<ComponentProps<"img">, "src"> & {
  imageId: MediaId | null | undefined;
};

export function MediaImage({ imageId, ...props }: MediaImageProps) {
  const source = useMediaUrl(imageId);
  if (source === undefined) {
    return null;
  }
  return <img src={source} {...props} />;
}
