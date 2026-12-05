import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema, Stream } from "effect";

import { UserData } from "@/app/services/user-data.ts";
import { StoredImage, StoredImagePlaceholder } from "@/app/ui/image.ts";
import type { MediaId } from "@/lib/db/types";

const StoredMediaImageMessage = UiSchema.TaggedEnum({
  ChangedMediaUrl: { url: Schema.NullOr(Schema.String) },
});

const isMediaId = (value: unknown): value is MediaId =>
  typeof value === "string";

export const StoredMediaImage = Html.component({
  name: "StoredMediaImage",
  props: Schema.Struct({
    imageId: Schema.declare(isMediaId),
    alt: Schema.optionalKey(Schema.String),
    class: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Struct({ url: Schema.NullOr(Schema.String) }),
  message: StoredMediaImageMessage,
}).make({
  init: () => ({ url: null }),
  update: ($, message) =>
    StoredMediaImageMessage.match(message, {
      ChangedMediaUrl: ({ url }) => $.evolve({ url }),
    }),
  subscriptions: ({ props }) => [
    Subscription.make("mediaUrl", props.imageId, (imageId) =>
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.mediaUrl(imageId)),
        Stream.map((url) =>
          StoredMediaImageMessage.ChangedMediaUrl({ url: url ?? null })
        )
      )
    ),
  ],
  view: (h, model) =>
    h.span.class("contents").children(
      model.url === null
        ? StoredImagePlaceholder(h, { class: h.props.class })
        : StoredImage(h, {
            src: model.url,
            alt: h.props.alt ?? "",
            class: h.props.class,
          })
    ),
});
