import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Pencil, Trash2 } from "@lucide/icons";
import { Effect, Schema, Stream } from "effect";

import { ConfirmDialog } from "@/app/components/ConfirmDialog.ts";
import { StoredMediaImage } from "@/app/components/StoredMediaImage.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Badge } from "@/app/ui/badge.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Separator } from "@/app/ui/separator.ts";
import { labelOf } from "@/lib/db/categories";
import { answerKeysOf, toQuizQuestion } from "@/lib/db/custom-question-codec";
import type { StoredCustomQuestion } from "@/lib/db/custom-question-codec";
import { LANGUAGES } from "@/lib/db/types";
import type { Language, MediaId } from "@/lib/db/types";

const QuestionListModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  pendingDelete: Schema.NullOr(Schema.String),
});

const QuestionListEvents = UiSchema.TaggedEnum({
  RequestedEdit: { id: Schema.String },
});

const QuestionListMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  PressedEdit: { id: Schema.String },
  OpenedDelete: { id: Schema.String },
  ClosedDelete: {},
  ConfirmedDelete: {},
});

export class DeleteCustomQuestion extends Command.Service<DeleteCustomQuestion>()(
  "customQuestions/DeleteCustomQuestion",
  { args: { id: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildQuestionDeleter() {
      const userData = yield* UserData;
      return ({ id }: { readonly id: string }) =>
        userData.deleteCustomQuestion(id);
    })
  );
}

interface QuestionContent {
  readonly text: string;
  readonly imageId: MediaId | undefined;
}

const questionContent = (
  question: StoredCustomQuestion,
  language: Language
): QuestionContent => {
  const content = toQuizQuestion(question, language).q;
  if (typeof content === "string") {
    return { text: content, imageId: undefined };
  }
  return { text: content.text[language] ?? "", imageId: content.imageId };
};

interface QuestionRowOptions<Msg> {
  readonly question: StoredCustomQuestion;
  readonly language: Language;
  readonly categoryName: string;
  readonly answersLabel: string;
  readonly editLabel: string;
  readonly deleteLabel: string;
  readonly showCategory: boolean;
  readonly onEdit: Msg;
  readonly onDelete: Msg;
}

const QuestionRow = <Msg>(h: Html.H<Msg>, options: QuestionRowOptions<Msg>) => {
  const content = questionContent(options.question, options.language);
  return h.article
    .class("space-y-2")
    .attr("data-slot", "question-row")
    .children(
      h.div.class("flex items-start justify-between gap-2").children(
        h.div
          .class("flex min-w-0 flex-wrap items-center gap-2")
          .children(
            options.showCategory
              ? Badge(h, { variant: "outline", class: "shrink-0" }).children(
                  options.categoryName
                )
              : undefined,
            h.span
              .class("text-muted-foreground text-xs")
              .children(
                `${answerKeysOf(options.question).length} ${options.answersLabel}`
              )
          ),
        h.div.class("flex shrink-0").children(
          Button(h, {
            variant: "ghost",
            size: "icon-sm",
            onPress: options.onEdit,
          })
            .attr("aria-label", options.editLabel)
            .attr("title", options.editLabel)
            .children(Icon(h, { icon: Pencil })),
          Button(h, {
            variant: "ghost",
            size: "icon-sm",
            onPress: options.onDelete,
          })
            .attr("aria-label", options.deleteLabel)
            .attr("title", options.deleteLabel)
            .children(Icon(h, { icon: Trash2 }))
        )
      ),
      h.p.class("text-sm leading-snug font-medium").children(content.text),
      content.imageId === undefined
        ? undefined
        : StoredMediaImage(h, {
            key: `${options.question.id}-image`,
            props: {
              imageId: content.imageId,
              class:
                "border-border bg-muted/40 max-h-28 rounded border object-contain",
            },
          })
    );
};

const QuestionListBase = Html.component({
  name: "QuestionList",
  props: Schema.Struct({ category: Schema.optional(Schema.String) }),
  model: QuestionListModel,
  message: QuestionListMessage,
  events: QuestionListEvents,
  queries: {
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
    },
    categories: {
      query: Categories,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    pendingDelete: null,
  }),
  update: ($, message) =>
    QuestionListMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      PressedEdit: ({ id }) => $.emit(QuestionListEvents.RequestedEdit({ id })),
      OpenedDelete: ({ id }) => $.evolve({ pendingDelete: id }),
      ClosedDelete: () => $.evolve({ pendingDelete: null }),
      ConfirmedDelete: () => {
        const id = $.model.pendingDelete;
        return id === null
          ? $.model
          : $.evolve({ pendingDelete: null }).run(
              DeleteCustomQuestion.make({ id })
            );
      },
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          QuestionListMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language } = model;
    const { category } = h.props;
    const all = customQuestionsOf(h.queries.customQuestions).toReversed();
    const questions =
      category === undefined
        ? all
        : all.filter((question) => question.categoria === category);
    const categories = categoriesOf(h.queries.categories);
    const editLabel = translate(language, "custom.editQuestion");
    const deleteLabel = translate(language, "custom.delete");
    const answersLabel = translate(language, "custom.answers");
    const title =
      category === undefined
        ? translate(language, "custom.savedTitle")
        : labelOf(categories, category, language);
    const pending =
      model.pendingDelete === null
        ? undefined
        : questions.find((question) => question.id === model.pendingDelete);

    return h.div.class("contents").children(
      h.section
        .class("flex flex-col gap-4")
        .attr("data-slot", "question-list")
        .children(
          h.div
            .class("flex flex-col gap-1")
            .children(
              h.h2
                .class("flex items-center gap-2 text-base font-semibold")
                .children(
                  title,
                  Badge(h, { variant: "secondary" }).children(
                    String(questions.length)
                  )
                ),
              h.p
                .class("text-muted-foreground text-sm")
                .children(translate(language, "custom.savedHint"))
            ),
          questions.length > 0
            ? questions.map((question, index) =>
                h.div.children(
                  index > 0 ? Separator(h, { class: "mb-3" }) : undefined,
                  QuestionRow(h, {
                    question,
                    language,
                    categoryName: labelOf(
                      categories,
                      question.categoria,
                      language
                    ),
                    answersLabel,
                    editLabel,
                    deleteLabel,
                    showCategory: category === undefined,
                    onEdit: QuestionListMessage.PressedEdit({
                      id: question.id,
                    }),
                    onDelete: QuestionListMessage.OpenedDelete({
                      id: question.id,
                    }),
                  })
                )
              )
            : h.div
                .class("flex flex-col gap-1")
                .children(
                  h.p
                    .class("text-sm font-medium")
                    .children(
                      translate(
                        language,
                        category === undefined
                          ? "custom.empty"
                          : "custom.emptyTitle"
                      )
                    ),
                  category === undefined
                    ? undefined
                    : h.p
                        .class("text-muted-foreground text-sm")
                        .children(
                          translate(language, "custom.emptyCategoryHint")
                        )
                )
        ),
      ConfirmDialog(h, {
        key: "confirm-delete",
        open: model.pendingDelete !== null,
        title: `${deleteLabel}?`,
        description:
          pending === undefined
            ? undefined
            : questionContent(pending, language).text,
        cancelLabel: translate(language, "common.cancel"),
        confirmLabel: deleteLabel,
        destructive: true,
        onConfirm: QuestionListMessage.ConfirmedDelete(),
        onClose: QuestionListMessage.ClosedDelete(),
      })
    );
  },
});

export const QuestionList = Component.provide(QuestionListBase, [
  DeleteCustomQuestion.layer,
]);
