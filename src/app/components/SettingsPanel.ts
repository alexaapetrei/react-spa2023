import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import {
  Download,
  HardDrive,
  LoaderCircle,
  Moon,
  Share,
  Sun,
} from "@lucide/icons";
import { Effect, Schema, Stream } from "effect";

import { translate } from "@/app/services/i18n.ts";
import { THEMES } from "@/app/services/theme.ts";
import { Button } from "@/app/ui/button.ts";
import { Sheet } from "@/app/ui/dialog.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Separator } from "@/app/ui/separator.ts";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { RestartProgress } from "./RestartProgress.ts";

const SettingsPanelMessage = UiSchema.TaggedEnum({
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  RequestedClose: {},
  CheckedOfflineReady: { ready: Schema.Boolean },
});

const SettingsPanelEvents = UiSchema.TaggedEnum({
  RequestedTheme: { theme: Schema.Literals(THEMES) },
  RequestedClose: {},
});

const serviceWorkerReady = Stream.fromEffect(
  Effect.promise(async (): Promise<boolean> => {
    if (!("serviceWorker" in navigator)) {
      return false;
    }
    try {
      await navigator.serviceWorker.ready;
      return true;
    } catch {
      return false;
    }
  })
);

const installCardClass = (offlineReady: boolean) =>
  offlineReady
    ? "border-green-500/30 bg-green-500/10 flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left"
    : "border-border/50 bg-muted/30 flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left";

const noMessage = (): undefined => undefined;

const offlineHint = (
  language: Language,
  offlineReady: boolean,
  isIos: boolean
): string => {
  if (!offlineReady) {
    return translate(language, "root.offlinePreparing");
  }
  return translate(
    language,
    isIos ? "root.iosInstallHint" : "root.offlineCached"
  );
};

const offlineStatusLabel = (
  language: Language,
  offlineReady: boolean
): string =>
  translate(
    language,
    offlineReady ? "root.offlineReady" : "root.offlineCaching"
  );

const offlineIconClass = (offlineReady: boolean): string =>
  offlineReady
    ? "text-sm leading-tight font-medium text-green-600 dark:text-green-400"
    : "text-sm leading-tight font-medium";

export const SettingsPanel = Html.component({
  name: "SettingsPanel",
  props: Schema.Struct({
    open: Schema.Boolean,
    language: Schema.Literals(LANGUAGES),
    theme: Schema.Literals(THEMES),
  }),
  model: Schema.Struct({
    offlineReady: Schema.Boolean,
    installed: Schema.Boolean,
  }),
  message: SettingsPanelMessage,
  events: SettingsPanelEvents,
}).make({
  init: () => ({ offlineReady: false, installed: false }),
  update: ($, message) =>
    SettingsPanelMessage.match(message, {
      RequestedTheme: ({ theme }) =>
        $.emit(SettingsPanelEvents.RequestedTheme({ theme })),
      RequestedClose: () => $.emit(SettingsPanelEvents.RequestedClose()),
      CheckedOfflineReady: ({ ready }) => $.evolve({ offlineReady: ready }),
    }),
  subscriptions: () =>
    import.meta.env.PROD
      ? [
          Subscription.make(
            "offlineReady",
            serviceWorkerReady.pipe(
              Stream.map((ready) =>
                SettingsPanelMessage.CheckedOfflineReady({ ready })
              )
            )
          ),
        ]
      : [],
  view: (h, model) => {
    const { language, theme } = h.props;
    const isIos = /iphone|ipad|ipod/iu.test(navigator.userAgent);
    const isStandalone = window.matchMedia(
      "(display-mode: standalone)"
    ).matches;
    const hint = offlineHint(language, model.offlineReady, isIos);

    return Sheet(h, {
      key: "settings",
      props: { open: h.props.open },
      onRequestOpen: noMessage,
      onRequestClose: () => SettingsPanelMessage.RequestedClose(),
      side: "left",
      class: "flex w-[300px] flex-col gap-6 overflow-y-auto p-4 sm:w-[350px]",
      headerClass: "p-0",
      title: translate(language, "nav.settings"),
      description: translate(language, "nav.settingsDescription"),
      children: [
        h.div.class("contents").children(
          h.section.class("space-y-2").children(
            h.h3
              .class("text-muted-foreground text-xs font-medium")
              .children(translate(language, "nav.theme")),
            h.div.class("grid grid-cols-2 gap-2").children(
              Button(h, {
                variant: theme === "light" ? "default" : "outline",
                size: "sm",
                onPress: SettingsPanelMessage.RequestedTheme({
                  theme: "light",
                }),
              }).children(
                Icon(h, { icon: Sun, class: "size-4" }),
                translate(language, "nav.light")
              ),
              Button(h, {
                variant: theme === "dark" ? "default" : "outline",
                size: "sm",
                onPress: SettingsPanelMessage.RequestedTheme({ theme: "dark" }),
              }).children(
                Icon(h, { icon: Moon, class: "size-4" }),
                translate(language, "nav.dark")
              )
            )
          ),
          Separator(h),
          RestartProgress(h, {
            key: "restart",
            props: { language, collapsed: false },
            onEmit: { Restarted: () => SettingsPanelMessage.RequestedClose() },
          }),
          import.meta.env.PROD && !model.installed && !isStandalone
            ? h.div.class("contents").children(
                Separator(h),
                h.div.class(installCardClass(model.offlineReady)).children(
                  h.div.class("relative shrink-0").children(
                    model.offlineReady
                      ? Icon(h, {
                          icon: HardDrive,
                          class: "size-5 text-green-500",
                        })
                      : Icon(h, {
                          icon: HardDrive,
                          class: "text-muted-foreground size-5",
                        })
                  ),
                  h.div
                    .class("min-w-0 flex-1")
                    .children(
                      h.p
                        .class(offlineIconClass(model.offlineReady))
                        .children(
                          offlineStatusLabel(language, model.offlineReady)
                        ),
                      h.p
                        .class(
                          "text-muted-foreground mt-0.5 text-xs leading-tight"
                        )
                        .children(hint)
                    ),
                  model.offlineReady
                    ? h.span.class("text-muted-foreground shrink-0").children(
                        Icon(h, {
                          icon: isIos ? Share : Download,
                          class: "size-4",
                        })
                      )
                    : h.span.class("text-primary shrink-0").children(
                        Icon(h, {
                          icon: LoaderCircle,
                          class: "size-4 animate-spin",
                        })
                      )
                )
              )
            : undefined
        ),
      ],
    });
  },
});
