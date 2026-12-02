import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { I18n } from "@/app/services/i18n.ts";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

export class ChangeLanguage extends Command.Service<ChangeLanguage>()(
  "app/ChangeLanguage",
  { args: { language: Schema.Literals(LANGUAGES) } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildLanguageChanger() {
      const i18n = yield* I18n;
      return ({ language }: { readonly language: Language }) =>
        i18n.change(language);
    })
  );
}
