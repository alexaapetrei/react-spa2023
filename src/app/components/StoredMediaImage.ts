import { Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Queue, Schema, Stream } from "effect";

import { UserData } from "@/app/services/user-data.ts";
import { StoredImage, StoredImagePlaceholder } from "@/app/ui/image.ts";
import type { MediaId } from "@/lib/db/types";

const StoredMediaImageMessage = UiSchema.TaggedEnum({
  ChangedMediaUrl: { url: Schema.NullOr(Schema.String) },
  BecameVisible: {},
});

const isMediaId = (value: unknown): value is MediaId =>
  typeof value === "string";

const VISIBLE_MARGIN = "320px";

export const StoredMediaImageReveal = Mount.makeStream(
  "StoredMediaImageReveal",
  {},
  (node: HTMLElement) =>
    Stream.callback<boolean>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          if (typeof IntersectionObserver !== "function") {
            Queue.offerUnsafe(queue, true);
            return (): void => undefined;
          }
          let revealed = false;
          const observer = new IntersectionObserver(
            (entries) => {
              if (revealed || !entries.some((entry) => entry.isIntersecting)) {
                return;
              }
              revealed = true;
              Queue.offerUnsafe(queue, true);
              observer.disconnect();
            },
            { rootMargin: VISIBLE_MARGIN }
          );
          observer.observe(node);
          return () => {
            observer.disconnect();
          };
        }),
        (dispose) => Effect.sync(dispose)
      )
    )
);

export const StoredMediaImage = Html.component({
  name: "StoredMediaImage",
  props: Schema.Struct({
    imageId: Schema.declare(isMediaId),
    alt: Schema.optionalKey(Schema.String),
    class: Schema.optionalKey(Schema.String),
    fit: Schema.optionalKey(Schema.Literals(["cover", "contain"])),
  }),
  model: Schema.Struct({
    url: Schema.NullOr(Schema.String),
    visible: Schema.Boolean,
  }),
  message: StoredMediaImageMessage,
}).make({
  init: () => ({ url: null, visible: false }),
  update: ($, message) =>
    StoredMediaImageMessage.match(message, {
      ChangedMediaUrl: ({ url }) => $.evolve({ url }),
      BecameVisible: () => $.evolve({ visible: true }),
    }),
  subscriptions: ({ model, props }) =>
    model.visible
      ? [
          Subscription.make("mediaUrl", props.imageId, (imageId) =>
            Stream.fromEffect(UserData).pipe(
              Stream.flatMap((userData) => userData.mediaUrl(imageId)),
              Stream.map((url) =>
                StoredMediaImageMessage.ChangedMediaUrl({ url: url ?? null })
              )
            )
          ),
        ]
      : [],
  view: (h, model) =>
    h.span.class("contents").children(
      model.url === null
        ? StoredImagePlaceholder(h, { class: h.props.class }).onMount(
            StoredMediaImageReveal({}).pipe(
              Mount.map(() => StoredMediaImageMessage.BecameVisible())
            )
          )
        : StoredImage(h, {
            src: model.url,
            alt: h.props.alt ?? "",
            class: h.props.class,
            fit: h.props.fit,
          })
    ),
});
