import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Pencil, Trash2 } from "@lucide/icons";
import { Effect, Schema, Stream } from "effect";

import { Modal } from "@/app/components/Modal.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Badge } from "@/app/ui/badge.ts";
import { Button } from "@/app/ui/button.ts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { StoredImage } from "@/app/ui/image.ts";
import { Separator } from "@/app/ui/separator.ts";
import { categoryLabel } from "@/lib/categories";
import { answerKeysOf, toQuizQuestion } from "@/lib/db/custom-question-codec";
import type { StoredCustomQuestion } from "@/lib/db/custom-question-codec";
import { LANGUAGES, isRecord } from "@/lib/db/types";
import type { Language, MediaId } from "@/lib/db/types";

const isStoredCustomQuestions = (
  value: unknown
): value is readonly StoredCustomQuestion[] =>
  Array.isArray(value) &&
  value.every(
    (item) =>
      isRecord(item) &&
      typeof item.id === "string" &&
      typeof item.categoria === "string"
  );

const CustomQuestions = Schema.declare(isStoredCustomQuestions);

const QuestionListModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  questions: CustomQuestions,
  pendingDelete: Schema.NullOr(Schema.String),
});

const QuestionListEvents = UiSchema.TaggedEnum({
  RequestedEdit: { id: Schema.String },
});

const QuestionListMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedCustomQuestions: { questions: CustomQuestions },
  PressedEdit: { id: Schema.String },
  OpenedDelete: { id: Schema.String },
  ClosedDelete: {},
  ConfirmedDelete: {},
});

const MediaThumbMessage = UiSchema.TaggedEnum({
  ChangedMediaUrl: { url: Schema.NullOr(Schema.String) },
});

const isMediaId = (value: unknown): value is MediaId =>
  typeof value === "string";

const MediaThumb = Html.component({
  name: "MediaThumb",
  props: Schema.Struct({
    imageId: Schema.declare(isMediaId),
    class: Schema.String,
  }),
  model: Schema.Struct({ url: Schema.NullOr(Schema.String) }),
  message: MediaThumbMessage,
}).make({
  init: () => ({ url: null }),
  update: ($, message) =>
    MediaThumbMessage.match(message, {
      ChangedMediaUrl: ({ url }) => $.evolve({ url }),
    }),
  subscriptions: ({ props }) => [
    Subscription.make("mediaUrl", props.imageId, (imageId) =>
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.mediaUrl(imageId)),
        Stream.map((url) =>
          MediaThumbMessage.ChangedMediaUrl({ url: url ?? null })
        )
      )
    ),
  ],
  view: (h, model) =>
    h.span.class("contents").children(
      StoredImage(h, {
        src: model.url ?? undefined,
        alt: "",
        class: h.props.class,
      })
    ),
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
  readonly answersLabel: string;
  readonly editLabel: string;
  readonly deleteLabel: string;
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
            Badge(h, { variant: "outline", class: "shrink-0" }).children(
              categoryLabel(options.question.categoria)
            ),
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
        : MediaThumb(h, {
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
  model: QuestionListModel,
  message: QuestionListMessage,
  events: QuestionListEvents,
}).make({
  init: () => ({
    language: currentLanguage(),
    questions: [],
    pendingDelete: null,
  }),
  update: ($, message) =>
    QuestionListMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedCustomQuestions: ({ questions }) => $.evolve({ questions }),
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
    Subscription.make(
      "customQuestions",
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.customQuestions),
        Stream.map((questions) =>
          QuestionListMessage.ChangedCustomQuestions({ questions })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language } = model;
    const questions = model.questions.toReversed();
    const editLabel = translate(language, "custom.editQuestion");
    const deleteLabel = translate(language, "custom.delete");
    const answersLabel = translate(language, "custom.answers");
    const pending =
      model.pendingDelete === null
        ? undefined
        : model.questions.find(
            (question) => question.id === model.pendingDelete
          );

    return h.div.class("contents").children(
      Card(h, { class: "h-fit" }).children(
        CardHeader(h).children(
          CardTitle(h, { class: "flex items-center gap-2" }).children(
            translate(language, "custom.savedTitle"),
            Badge(h, { variant: "secondary" }).children(
              String(questions.length)
            )
          ),
          CardDescription(h).children(translate(language, "custom.savedHint"))
        ),
        CardContent(h, { class: "space-y-3" }).children(
          questions.length > 0
            ? questions.map((question, index) =>
                h.div.children(
                  index > 0 ? Separator(h, { class: "mb-3" }) : undefined,
                  QuestionRow(h, {
                    question,
                    language,
                    answersLabel,
                    editLabel,
                    deleteLabel,
                    onEdit: QuestionListMessage.PressedEdit({
                      id: question.id,
                    }),
                    onDelete: QuestionListMessage.OpenedDelete({
                      id: question.id,
                    }),
                  })
                )
              )
            : h.p
                .class("text-muted-foreground text-sm")
                .children(translate(language, "custom.empty"))
        )
      ),
      Modal(h, {
        key: "confirm-delete",
        props: { open: model.pendingDelete !== null },
        onRequestClose: () => QuestionListMessage.ClosedDelete(),
        title: `${deleteLabel}?`,
        description:
          pending === undefined
            ? undefined
            : questionContent(pending, language).text,
        closeLabel: translate(language, "common.cancel"),
        children: h.div.class("mt-4 flex justify-end gap-2").children(
          Button(h, {
            variant: "outline",
            onPress: QuestionListMessage.ClosedDelete(),
          })
            .attr("data-action", "cancel-delete")
            .children(translate(language, "common.cancel")),
          Button(h, {
            variant: "destructive",
            onPress: QuestionListMessage.ConfirmedDelete(),
          }).children(deleteLabel)
        ),
      })
    );
  },
});

export const QuestionList = Component.provide(QuestionListBase, [
  DeleteCustomQuestion.layer,
]);
