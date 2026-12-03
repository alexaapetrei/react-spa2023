import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema, Stream } from "effect";

import { I18n, currentLanguage, languageLabels, translate } from "@/app/services/i18n.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { Button } from "@/app/ui/button.ts";
import { Input } from "@/app/ui/input.ts";
import { labelClass } from "@/app/ui/label.ts";
import { addCategory } from "@/lib/db/category-write";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

const emptyLabels = (): Record<Language, string> => ({
  ro: "",
  en: "",
  de: "",
  hu: "",
});

const CategoryPanelArgs = Schema.Struct({
  ro: Schema.String,
  en: Schema.String,
  de: Schema.String,
  hu: Schema.String,
});

const CategoryPanelMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  UpdatedLabel: {
    language: Schema.Literals(LANGUAGES),
    value: Schema.String,
  },
  Submitted: {},
  Saved: {},
  Failed: {},
});

const CategoryPanelModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  labels: Schema.Struct({
    ro: Schema.String,
    en: Schema.String,
    de: Schema.String,
    hu: Schema.String,
  }),
  status: Schema.Literals(["idle", "saving", "saved", "error"]),
});

class SaveCategory extends Command.Service<SaveCategory>()(
  "categories/SaveCategory",
  { args: CategoryPanelArgs, success: CategoryPanelMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildCategorySaver() {
      const store = yield* UserStore;
      return (args: typeof CategoryPanelArgs.Type) =>
        Effect.try({
          try: () => addCategory(args, store),
          catch: (cause) => cause,
        }).pipe(
          Effect.match({
            onFailure: () => CategoryPanelMessage.Failed(),
            onSuccess: () => CategoryPanelMessage.Saved(),
          })
        );
    })
  );
}

const CategoryPanelBase = Html.component({
  name: "CategoryPanel",
  model: CategoryPanelModel,
  message: CategoryPanelMessage,
}).make({
  init: () => ({
    language: currentLanguage(),
    labels: emptyLabels(),
    status: "idle",
  }),
  update: ($, message) =>
    CategoryPanelMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      UpdatedLabel: ({ language, value }) =>
        $.evolve({
          labels: { ...$.model.labels, [language]: value },
          status: "idle",
        }),
      Submitted: () => {
        const hasLabel = LANGUAGES.some(
          (language) => $.model.labels[language].trim().length > 0
        );
        if (!hasLabel || $.model.status === "saving") {
          return $.evolve({ status: "idle" });
        }
        return $.evolve({ status: "saving" }).run(
          SaveCategory.make($.model.labels)
        );
      },
      Saved: () => $.evolve({ labels: emptyLabels(), status: "saved" }),
      Failed: () => $.evolve({ status: "error" }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          CategoryPanelMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const t = (key: string, vars?: Record<string, string>): string =>
      translate(model.language, key, vars);
    const status =
      model.status === "saved"
        ? h.p.class("text-sm text-green-600").children(t("categories.added"))
        : model.status === "error"
          ? h.p
              .class("text-destructive text-sm")
              .attr("role", "alert")
              .children(t("categories.storage"))
          : null;

    return h.section
      .class("border-border/60 flex flex-col gap-3 border-t pt-5")
      .children(
        h.div.children(
          h.h2.class("text-base font-semibold").children(t("categories.title")),
          h.p
            .class("text-muted-foreground text-sm")
            .children(t("categories.subtitle"))
        ),
        h.div.class("grid gap-3 sm:grid-cols-2").children(
          ...LANGUAGES.map((language) =>
            h.label.class("flex flex-col gap-1.5").children(
              h.span.class(labelClass).children(
                t("categories.name", {
                  language: languageLabels[language],
                })
              ),
              Input(h, {
                value: model.labels[language],
                class: "w-full",
                onUpdate: ({ value }) =>
                  CategoryPanelMessage.UpdatedLabel({ language, value }),
              })
            )
          )
        ),
        h.div.class("flex items-center gap-3").children(
          Button(h, {
            props: {
              disabled:
                model.status === "saving" ||
                !LANGUAGES.some(
                  (language) => model.labels[language].trim().length > 0
                ),
            },
            onPress: CategoryPanelMessage.Submitted(),
          }).children(t("categories.add")),
          status
        )
      );
  },
});

export const CategoryPanel = Component.provide(CategoryPanelBase, [
  SaveCategory.layer,
]);
