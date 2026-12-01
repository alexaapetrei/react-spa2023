import { Command, Component, Router, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Trash } from "@lucide/icons";
import { Effect, Schema } from "effect";

import { AppRoute } from "@/app/routes.ts";
import { translate } from "@/app/services/i18n.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { clearAllProgress } from "@/lib/db/progress";
import { LANGUAGES } from "@/lib/db/types";

import { Modal } from "./Modal.ts";

const RestartProgressMessage = UiSchema.TaggedEnum({
  OpenedConfirm: {},
  ClosedConfirm: {},
  ConfirmedRestart: {},
});

const RestartProgressEvents = UiSchema.TaggedEnum({
  Restarted: {},
});

const ClearProgress = Command.make("ClearProgress", {}, () =>
  Effect.sync(() => clearAllProgress()).pipe(Effect.as(Component.noop))
);

const goHome = () =>
  Router.push(AppRoute, AppRoute.Home()).pipe(Command.asNoop);

export const RestartProgress = Html.component({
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
      Modal(h, {
        key: "confirm",
        props: { open: model.confirming },
        onRequestClose: () => RestartProgressMessage.ClosedConfirm(),
        title: translate(language, "common.resetConfirmTitle"),
        description: translate(language, "common.resetConfirmText"),
        closeLabel: translate(language, "common.cancel"),
        children: h.div.class("mt-4 flex justify-end gap-2").children(
          Button(h, {
            variant: "outline",
            onPress: RestartProgressMessage.ClosedConfirm(),
          }).children(translate(language, "common.cancel")),
          Button(h, {
            variant: "destructive",
            onPress: RestartProgressMessage.ConfirmedRestart(),
          }).children(label)
        ),
      })
    );
  },
});
