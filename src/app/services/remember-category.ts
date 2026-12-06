import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { UserStore } from "@/app/services/user-store.ts";
import { rememberCategory } from "@/lib/db/last-category";

export class RememberCategory extends Command.Service<RememberCategory>()(
  "app/RememberCategory",
  { args: { id: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildRememberCategory() {
      const store = yield* UserStore;
      return ({ id }: { readonly id: string }) =>
        Effect.sync(() => {
          rememberCategory(id, store);
        });
    })
  );
}
