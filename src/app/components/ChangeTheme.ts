import { Command } from "@effect/ui";
import { Effect, Schema } from "effect";

import { THEMES, ThemeService } from "@/app/services/theme.ts";
import type { Theme } from "@/app/services/theme.ts";

export class ChangeTheme extends Command.Service<ChangeTheme>()(
  "app/ChangeTheme",
  { args: { theme: Schema.Literals(THEMES) } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildThemeChanger() {
      const themeService = yield* ThemeService;
      return ({ theme }: { readonly theme: Theme }) =>
        themeService.change(theme);
    })
  );
}
