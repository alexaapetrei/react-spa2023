import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema, Stream } from "effect";

import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import type { Language } from "@/lib/db/types";
import { LANGUAGES } from "@/lib/db/types";

import { CategoryPanel } from "./CategoryPanel.ts";
import { QuestionForm } from "./QuestionForm.ts";
import { QuestionList } from "./QuestionList.ts";
import { ZipPanel } from "./ZipPanel.ts";

const CustomQuestionsMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedEdit: { id: Schema.String },
  CancelledEdit: {},
  SavedQuestion: {},
});

const CustomQuestionsModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  editingId: Schema.NullOr(Schema.String),
});

export const CustomQuestionsPage = Html.component({
  name: "CustomQuestionsPage",
  model: CustomQuestionsModel,
  message: CustomQuestionsMessage,
}).make({
  init: () => ({ language: currentLanguage(), editingId: null }),
  update: ($, message) =>
    CustomQuestionsMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      RequestedEdit: ({ id }) => $.evolve({ editingId: id }),
      CancelledEdit: () => $.evolve({ editingId: null }),
      SavedQuestion: () => $.evolve({ editingId: null }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language: Language) =>
          CustomQuestionsMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language, editingId } = model;

    return h.div.class("mx-auto flex max-w-6xl flex-col gap-6").children(
      h.header
        .class("flex flex-wrap items-end justify-between gap-3")
        .children(
          h.div.children(
            h.h1
              .class("text-2xl font-semibold tracking-tight")
              .children(translate(language, "custom.title")),
            h.p
              .class("text-muted-foreground text-sm")
              .children(translate(language, "custom.subtitle"))
          )
        ),
      ZipPanel(h, { key: "zip" }),
      CategoryPanel(h, { key: "categories" }),
      h.div
        .class("grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]")
        .children(
          QuestionForm(h, {
            key: editingId ?? "new-question",
            props: { questionId: editingId ?? undefined },
            onEmit: {
              Saved: () => CustomQuestionsMessage.SavedQuestion(),
              Cancelled: () => CustomQuestionsMessage.CancelledEdit(),
            },
          }),
          QuestionList(h, {
            key: "list",
            onEmit: {
              RequestedEdit: ({ id }) =>
                CustomQuestionsMessage.RequestedEdit({ id }),
            },
          })
        )
    );
  },
});
