import { Context, Layer } from "effect";
import type { MergeableStore } from "tinybase";

import { userStore } from "@/lib/db/store.ts";

export class UserStore extends Context.Service<UserStore, MergeableStore>()(
  "UserStore"
) {
  static readonly layer = Layer.sync(UserStore, userStore);

  static layerFor(store: MergeableStore): Layer.Layer<UserStore> {
    return Layer.succeed(UserStore, store);
  }
}
