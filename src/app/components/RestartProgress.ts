import { Command, Component, Router, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Trash } from "@lucide/icons";
import { Effect, Schema } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";

import { ConfirmDialog } from "./ConfirmDialog.ts";

const RestartProgressMessage = UiSchema.TaggedEnum({
  OpenedConfirm: {},
  ClosedConfirm: {},
  ConfirmedRestart: {},
});

const RestartProgressEvents = UiSchema.TaggedEnum({
  Restarted: {},
});

class ClearProgress extends Command.Service<ClearProgress>()(
  "ClearProgress",
  {}
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildProgressClearer() {
      const userData = yield* UserData;
      return () => userData.resetAllProgress().pipe(Effect.as(Component.noop));
    })
  );
}

const goHome = () =>
  Router.push(AppRoute, AppRoute.Home()).pipe(Command.asNoop);

const RestartProgressBase = Html.component({
  name: "RestartProgress",
  props: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
  }),
  model: Schema.Struct({ confirming: Schema.Boolean }),
  message: RestartProgressMessage,
  events: RestartProgressEvents,
}).make({
  init: () => ({ confirming: false }),
  update: ($, message) =>
    RestartProgressMessage.match(message, {
      OpenedConfirm: () => $.evolve({ confirming: true }),
      ClosedConfirm: () => $.evolve({ confirming: false }),
      ConfirmedRestart: () =>
        $.set({ confirming: false })
          .emit(RestartProgressEvents.Restarted())
          .run(ClearProgress.make(), goHome()),
    }),
  view: (h, model) => {
    const { language } = h.props;
    const label = translate(language, "common.reset");
    return h.div.class("contents").children(
      Button(h, {
        variant: "destructive",
        class: "h-12 w-full px-4 text-base",
        onPress: RestartProgressMessage.OpenedConfirm(),
      })
        .attr("aria-label", label)
        .attr("title", label)
        .children(Icon(h, { icon: Trash, class: "size-4" }), label),
      ConfirmDialog(h, {
        key: "confirm",
        open: model.confirming,
        title: translate(language, "common.resetConfirmTitle"),
        description: translate(language, "common.resetConfirmText"),
        cancelLabel: translate(language, "common.cancel"),
        confirmLabel: label,
        destructive: true,
        onConfirm: RestartProgressMessage.ConfirmedRestart(),
        onClose: RestartProgressMessage.ClosedConfirm(),
      })
    );
  },
});

export const RestartProgress = Component.provide(RestartProgressBase, [
  ClearProgress.layer,
]);
