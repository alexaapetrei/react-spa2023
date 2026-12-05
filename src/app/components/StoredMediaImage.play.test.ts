import { HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";
import { describe } from "vite-plus/test";

import { UserData } from "@/app/services/user-data.ts";
import { mediaIdFromHash } from "@/lib/db/keys";
import { createUserStore } from "@/lib/db/store";
import type { MediaId } from "@/lib/db/types";

import {
  StoredMediaImage,
  StoredMediaImageReveal,
} from "./StoredMediaImage.ts";

const mediaId = (value: string): MediaId => mediaIdFromHash(value);

const mediaLayer = (url: Stream.Stream<string>) =>
  Layer.effect(
    UserData,
    Effect.gen(function* overridesMediaUrl() {
      const service = yield* UserData;
      return { ...service, mediaUrl: () => url };
    })
  )
    .pipe(Layer.provide(UserData.layerFor(createUserStore())))
    .pipe(Layer.provideMerge(TestHost.layer()));

describe("Stored media image", () => {
  it.effect("renders the stored URL with the alt and class options", () =>
    Effect.gen(function* rendersOptions() {
      const play = yield* HtmlPlay.make(StoredMediaImage, {
        imageId: mediaId("media-1"),
        alt: "Question",
        class: "thumb",
      });

      yield* play.mounted(StoredMediaImageReveal, true);

      const image = Locator.tag("img");

      yield* play.expect(image).toHaveAttribute("src", "blob:media-1");
      yield* play.expect(image).toHaveAttribute("alt", "Question");
      yield* play.expect(image).toHaveAttribute("class", "thumb");
    }).pipe(
      Effect.scoped,
      Effect.provide(mediaLayer(Stream.succeed("blob:media-1")))
    )
  );

  it.effect("defaults the alt text when the option is left out", () =>
    Effect.gen(function* defaultsAlt() {
      const play = yield* HtmlPlay.make(StoredMediaImage, {
        imageId: mediaId("media-2"),
      });

      yield* play.mounted(StoredMediaImageReveal, true);

      yield* play.expect(Locator.tag("img")).toHaveAttribute("alt", "");
    }).pipe(
      Effect.scoped,
      Effect.provide(mediaLayer(Stream.succeed("blob:media-2")))
    )
  );

  it.effect("renders nothing while the media stream has no URL", () =>
    Effect.gen(function* waitsForUrl() {
      const play = yield* HtmlPlay.make(StoredMediaImage, {
        imageId: mediaId("media-3"),
      });

      yield* play.expect(Locator.tag("img")).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(mediaLayer(Stream.never)))
  );
});
