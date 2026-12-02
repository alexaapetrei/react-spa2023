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
    collapsed: Schema.Boolean,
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
    const { language, collapsed } = h.props;
    const label = translate(language, "common.reset");
    const labelNode = collapsed ? h.span.class("md:hidden") : h.span;
    return h.div.class("contents").children(
      Button(h, {
        variant: "destructive",
        size: "sm",
        class: collapsed ? "w-full md:mx-auto md:size-8 md:px-0" : "w-full",
        onPress: RestartProgressMessage.OpenedConfirm(),
      })
        .attr("aria-label", label)
        .attr("title", label)
        .children(
          Icon(h, {
            icon: Trash,
            class: collapsed ? "size-4 md:mr-0" : "mr-2 size-4",
          }),
          labelNode.children(label)
        ),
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
