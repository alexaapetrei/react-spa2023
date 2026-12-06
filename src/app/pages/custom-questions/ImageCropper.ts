import { Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { createCropper } from "@zriz/core";
import type { Cropper } from "@zriz/core";
import {
  areaKeyHandlers,
  attachImage,
  bindArea,
  bindDial,
  bindDialTicks,
  bindHandle,
  bindMask,
  bindPhoto,
  bindState,
  bindViewport,
  exportCrop,
  loadImage,
} from "@zriz/core/dom";

import "@zriz/core/styles.css";
import { Effect, Queue, Schema, Stream } from "effect";

import { getMedia } from "@/lib/db/media";
import { MediaIdSchema } from "@/lib/db/types";

const CORNERS = [
  "top-left",
  "top-right",
  "bottom-right",
  "bottom-left",
] as const;

const MAX_EXPORT_SIDE = 1024;
const EXPORT_QUALITY = 0.85;

const ImageCropperMessage = UiSchema.TaggedEnum({
  Loaded: {},
  Failed: {},
  Applied: { file: Schema.instanceOf(File) },
});

const ImageCropperEvents = UiSchema.TaggedEnum({
  Ready: {},
  Applied: { file: Schema.instanceOf(File) },
  Failed: {},
});

const cropFileOf = async (
  cropper: Cropper,
  signal: AbortSignal
): Promise<File | null> => {
  try {
    const { blob, type } = await exportCrop(cropper, {
      type: "image/webp",
      quality: EXPORT_QUALITY,
      maxSize: { width: MAX_EXPORT_SIDE, height: MAX_EXPORT_SIDE },
      signal,
    });
    if (signal.aborted) {
      return null;
    }
    const extension = type.split("/")[1] ?? "webp";
    return new File([blob], `crop.${extension}`, { type });
  } catch {
    return null;
  }
};

const CropperMount = Mount.makeStream(
  "ImageCropperMount",
  {
    args: {
      imageId: MediaIdSchema,
    },
  },
  (node: HTMLElement, args) =>
    Stream.callback<typeof ImageCropperMessage.Type>((queue) =>
      Effect.gen(function* mountCropper() {
        const part = (item: string): HTMLElement | null =>
          node.querySelector<HTMLElement>(`[data-zriz-item="${item}"]`);

        const viewport = part("viewport");
        const photo = part("image");
        const mask = part("mask");
        const area = part("area");
        const dial = part("dial");
        const ticks = part("dial-ticks");

        if (
          viewport === null ||
          photo === null ||
          mask === null ||
          area === null ||
          dial === null ||
          ticks === null
        ) {
          Queue.offerUnsafe(queue, ImageCropperMessage.Failed());
          return;
        }

        const load = new AbortController();
        let exporting: AbortController | undefined;

        const created = createCropper({});

        const cleanups: (() => void)[] = [
          bindState(created, node),
          bindViewport(created, viewport, { wheel: "pan" }),
          bindPhoto(created, photo),
          bindMask(created, mask),
          bindArea(created, area),
          bindDial(created, dial),
          bindDialTicks(created, ticks),
        ];

        for (const corner of CORNERS) {
          const handle = area.querySelector<HTMLElement>(
            `[data-zriz-handle="${corner}"]`
          );
          if (handle !== null) {
            cleanups.push(bindHandle(created, handle, corner));
          }
        }

        const keys = areaKeyHandlers(created);
        area.addEventListener("keydown", keys.onKeyDown);
        area.addEventListener("keyup", keys.onKeyUp);
        area.addEventListener("blur", keys.onBlur);

        let applying = false;

        const onApplyClick = (event: Event): void => {
          const { target } = event;
          if (
            applying ||
            !node.isConnected ||
            !(target instanceof Element) ||
            target.closest("[data-crop-apply]") === null
          ) {
            return;
          }
          applying = true;
          exporting?.abort();
          const controller = new AbortController();
          exporting = controller;
          void (async () => {
            const file = await cropFileOf(created, controller.signal);
            applying = false;
            if (file !== null && !controller.signal.aborted) {
              Queue.offerUnsafe(queue, ImageCropperMessage.Applied({ file }));
            }
          })();
        };

        document.addEventListener("click", onApplyClick, true);

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            load.abort();
            exporting?.abort();
            document.removeEventListener("click", onApplyClick, true);
            area.removeEventListener("keydown", keys.onKeyDown);
            area.removeEventListener("keyup", keys.onKeyUp);
            area.removeEventListener("blur", keys.onBlur);
            keys.release();
            for (const cleanup of cleanups.toReversed()) {
              cleanup();
            }
            attachImage(created, null);
            created.destroy();
          })
        );

        const blob = yield* Effect.promise(
          async () => await getMedia(args.imageId)
        );
        if (blob === undefined) {
          Queue.offerUnsafe(queue, ImageCropperMessage.Failed());
          return;
        }

        const loaded = yield* Effect.promise(async () => {
          try {
            return await loadImage(blob, { signal: load.signal });
          } catch {
            return null;
          }
        });

        if (loaded === null) {
          Queue.offerUnsafe(queue, ImageCropperMessage.Failed());
          return;
        }

        attachImage(created, loaded);
        Queue.offerUnsafe(queue, ImageCropperMessage.Loaded());
        yield* Effect.never;
      })
    )
);

export const ImageCropper = Html.component({
  name: "ImageCropper",
  props: Schema.Struct({
    imageId: MediaIdSchema,
    areaLabel: Schema.String,
    dialLabel: Schema.String,
  }),
  model: Schema.Struct({ ready: Schema.Boolean }),
  message: ImageCropperMessage,
  events: ImageCropperEvents,
}).make({
  init: () => ({ ready: false }),
  update: ($, message) =>
    ImageCropperMessage.match(message, {
      Loaded: () => $.evolve({ ready: true }).emit(ImageCropperEvents.Ready()),
      Failed: () =>
        $.evolve({ ready: false }).emit(ImageCropperEvents.Failed()),
      Applied: ({ file }) => $.emit(ImageCropperEvents.Applied({ file })),
    }),
  view: (h) =>
    h.div
      .class("flex flex-col gap-3")
      .attr("data-zriz-item", "root")
      .onMount(CropperMount({ imageId: h.props.imageId }))
      .children(
        h.div
          .class("bg-muted/40 relative overflow-hidden rounded-lg border")
          .attr("data-zriz-item", "viewport")
          .style({ height: "280px", padding: "24px" })
          .children(
            h.div.attr("data-zriz-item", "image"),
            h.div.attr("data-zriz-item", "mask"),
            h.div
              .attr("data-zriz-item", "area")
              .attr("role", "application")
              .attr("tabindex", "0")
              .attr("aria-label", h.props.areaLabel)
              .style({ position: "absolute" })
              .children(
                ...CORNERS.map((corner) =>
                  h.div
                    .class("zriz-handle")
                    .attr("data-zriz-item", "handle")
                    .attr("data-zriz-handle", corner)
                    .attr("data-edge", corner)
                    .attr("aria-hidden", "true")
                )
              )
          ),
        h.div
          .class("max-w-[361px]")
          .attr("data-zriz-item", "dial")
          .attr("aria-label", h.props.dialLabel)
          .style({ position: "relative" })
          .children(h.div.class("w-full").attr("data-zriz-item", "dial-ticks"))
      ),
});
