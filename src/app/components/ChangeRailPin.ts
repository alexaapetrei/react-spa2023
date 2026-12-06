import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { RailPreference } from "@/app/services/rail-preference.ts";

export class ChangeRailPin extends Command.Service<ChangeRailPin>()(
  "app/ChangeRailPin",
  { args: { pinned: Schema.Boolean } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildRailPinChanger() {
      const preference = yield* RailPreference;
      return ({ pinned }: { readonly pinned: boolean }) =>
        preference.change(pinned);
    })
  );
}
