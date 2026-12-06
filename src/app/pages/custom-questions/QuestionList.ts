import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlCommand } from "@effect/ui/html";
import { Pencil, RotateCcw, Search, Trash2, X } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";

import { StoredMediaImage } from "@/app/components/StoredMediaImage.ts";
import { correctKeysOf } from "@/app/pages/categoria/TestView.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { LoadCategoria } from "@/app/queries/LoadCategoria.ts";
import { QuestionEdits, questionEditsOf } from "@/app/queries/QuestionEdits.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Badge } from "@/app/ui/badge.ts";
import { Button } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Input } from "@/app/ui/input.ts";
import { Separator } from "@/app/ui/separator.ts";
import { builtinAssetOf, builtinAssetPath } from "@/lib/db/builtin-corpus.ts";
import { labelOf } from "@/lib/db/categories";
import { contentText } from "@/lib/db/corpus/corpus";
import { normalizeSearchText } from "@/lib/db/corpus/search-text";
import {
  mergedBuiltInQuestion,
  toQuizQuestion,
} from "@/lib/db/custom-question-codec";
import type { StoredCustomQuestion } from "@/lib/db/custom-question-codec";
import type { StoredQuestionEdit } from "@/lib/db/question-edits";
import { isStoredQuestion } from "@/lib/db/stored-questions";
import { LANGUAGES } from "@/lib/db/types";
import type { Language, MediaId } from "@/lib/db/types";
import type { Category } from "@/lib/quiz-types";

import { ResetQuestionEdit } from "./ResetQuestionEdit.ts";
import { RestoreQuestion } from "./RestoreQuestion.ts";

const SearchControl = Html.ref("QuestionListSearch", "input");

const PAGE_SIZE = 50;
const UNDO_MS = 8000;

const UndoState = Schema.Struct({
  kind: Schema.Literals(["deleted", "reset"]),
  question: Schema.declare(isStoredQuestion),
});

const QuestionListModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  filter: Schema.String,
  appliedFilter: Schema.String,
  searching: Schema.Boolean,
  shown: Schema.Number,
  undo: Schema.NullOr(UndoState),
});

const QuestionListEvents = UiSchema.TaggedEnum({
  RequestedEdit: { id: Schema.String, label: Schema.String },
  RequestedCreate: {},
});

const QuestionListMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  PressedEdit: { id: Schema.String, label: Schema.String },
  PressedDelete: { id: Schema.String },
  PressedReset: { id: Schema.String },
  UpdatedFilter: { value: Schema.String },
  AppliedFilter: { value: Schema.String },
  OpenedSearch: {},
  ClosedSearch: {},
  PressedCreate: {},
  ShownMore: {},
  Undone: {},
  ClearedUndo: {},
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

const builtInViews = new WeakMap<
  Category,
  { language: Language; edit: StoredQuestionEdit | undefined; quiz: Category }
>();

const builtInQuiz = (
  question: Category,
  edit: StoredQuestionEdit | undefined,
  language: Language
): Category => {
  const cached = builtInViews.get(question);
  if (
    cached !== undefined &&
    cached.language === language &&
    cached.edit === edit
  ) {
    return cached.quiz;
  }
  const quiz = mergedBuiltInQuestion(question, edit, language);
  builtInViews.set(question, { language, edit, quiz });
  return quiz;
};

const storedViews = new WeakMap<
  StoredCustomQuestion,
  { language: Language; quiz: Category }
>();

const storedQuiz = (
  question: StoredCustomQuestion,
  language: Language
): Category => {
  const cached = storedViews.get(question);
  if (cached !== undefined && cached.language === language) {
    return cached.quiz;
  }
  const quiz = toQuizQuestion(question, language);
  storedViews.set(question, { language, quiz });
  return quiz;
};

const questionContent = (
  question: StoredCustomQuestion,
  language: Language
): QuestionContent => {
  const content = storedQuiz(question, language).q;
  if (typeof content === "string") {
    return { text: content, imageId: undefined };
  }
  return { text: content.text[language] ?? "", imageId: content.imageId };
};

const builtInContent = (
  question: Category,
  edit: StoredQuestionEdit | undefined,
  language: Language
) => {
  const merged = builtInQuiz(question, edit, language);
  return {
    text: contentText(merged.q, language),
    answers: Object.keys(merged.ans).length,
    imageId: typeof merged.q === "string" ? undefined : merged.q.imageId,
  };
};

interface RowAnswer {
  readonly text: string;
  readonly correct: boolean;
}

const answersOf = (quiz: Category, language: Language): RowAnswer[] => {
  const correct = new Set(correctKeysOf(quiz));
  return Object.entries(quiz.ans)
    .map(([key, answer]) => ({
      text: contentText(answer, language),
      correct: correct.has(key),
    }))
    .filter((answer) => answer.text.length > 0);
};

const rowClass = "flex flex-col gap-2 py-2 md:flex-row md:items-start md:gap-4";

const rowImageClass =
  "border-border bg-muted/40 max-h-40 w-full rounded border object-cover md:order-first md:h-24 md:w-40 md:max-h-none md:shrink-0";

const answerList = <Msg>(h: Html.H<Msg>, answers: readonly RowAnswer[]) =>
  answers.length === 0
    ? undefined
    : h.ul
        .class("flex flex-col gap-0.5 text-xs")
        .children(
          ...answers.map((answer) =>
            h.li
              .class(
                cn(
                  "rounded-md px-2 py-1 leading-snug",
                  answer.correct
                    ? "bg-green-600/10 text-green-600"
                    : "bg-muted text-muted-foreground"
                )
              )
              .children(answer.text)
          )
        );

const quizSearch = (quiz: Category, language: Language): string =>
  normalizeSearchText(
    [
      contentText(quiz.q, language),
      ...Object.values(quiz.ans).map((answer) => contentText(answer, language)),
    ].join(" ")
  );

const builtInSearch = (
  question: Category,
  edit: StoredQuestionEdit | undefined,
  language: Language
): string => quizSearch(builtInQuiz(question, edit, language), language);

const storedSearch = (
  question: StoredCustomQuestion,
  language: Language
): string => quizSearch(storedQuiz(question, language), language);

interface QuestionRowOptions<Msg> {
  readonly question: StoredCustomQuestion;
  readonly language: Language;
  readonly categoryName: string;
  readonly editLabel: string;
  readonly deleteLabel: string;
  readonly showCategory: boolean;
  readonly onEdit: (label: string) => Msg;
  readonly onDelete: Msg;
}

const QuestionRow = <Msg>(h: Html.H<Msg>, options: QuestionRowOptions<Msg>) => {
  const content = questionContent(options.question, options.language);
  const answers = answersOf(
    storedQuiz(options.question, options.language),
    options.language
  );
  return h.article
    .class(rowClass)
    .attr("data-slot", "question-row")
    .children(
      h.div.class("min-w-0 w-full flex-1 space-y-2 py-1").children(
        h.div.class("flex items-start gap-2").children(
          h.p
            .class(
              "min-w-0 flex-1 text-sm leading-relaxed font-medium break-words"
            )
            .children(content.text),
          h.div.class("flex shrink-0 items-center gap-2").children(
            Button(h, {
              variant: "secondary",
              size: "icon-lg",
              class: "size-11",
              onPress: options.onEdit(content.text),
            })
              .attr("aria-label", options.editLabel)
              .attr("title", options.editLabel)
              .children(Icon(h, { icon: Pencil })),
            Button(h, {
              variant: "secondary",
              size: "icon-lg",
              class: "size-11",
              onPress: options.onDelete,
            })
              .attr("aria-label", options.deleteLabel)
              .attr("title", options.deleteLabel)
              .children(Icon(h, { icon: Trash2 }))
          )
        ),
        answerList(h, answers),
        options.showCategory
          ? h.div
              .class("flex min-w-0 flex-wrap items-center gap-2")
              .children(
                Badge(h, { variant: "outline", class: "shrink-0" }).children(
                  options.categoryName
                )
              )
          : undefined
      ),
      content.imageId === undefined
        ? undefined
        : StoredMediaImage(h, {
            key: `${options.question.id}-image`,
            props: {
              imageId: content.imageId,
              class: rowImageClass,
            },
          })
    );
};

interface BuiltInRowOptions<Msg> {
  readonly question: Category;
  readonly categoria: string;
  readonly edit: StoredQuestionEdit | undefined;
  readonly language: Language;
  readonly editedLabel: string;
  readonly editLabel: string;
  readonly resetLabel: string;
  readonly onEdit: (label: string) => Msg;
  readonly onReset: Msg;
}

const BuiltInRow = <Msg>(h: Html.H<Msg>, options: BuiltInRowOptions<Msg>) => {
  const content = builtInContent(
    options.question,
    options.edit,
    options.language
  );
  const edited =
    options.edit !== undefined &&
    options.edit.content[options.language] !== undefined;
  const asset =
    edited || options.categoria === ""
      ? undefined
      : builtinAssetOf(options.question, options.categoria);
  const storedImage =
    content.imageId === undefined
      ? undefined
      : StoredMediaImage(h, {
          key: `${options.question.id}-image`,
          props: {
            imageId: content.imageId,
            class: rowImageClass,
          },
        });
  const builtinImage =
    asset === undefined
      ? undefined
      : h.img.class(rowImageClass).attrs({
          src: builtinAssetPath(asset),
          alt: "",
          loading: "lazy",
          decoding: "async",
        });
  const answers = answersOf(
    builtInQuiz(options.question, options.edit, options.language),
    options.language
  );
  return h.article
    .class(rowClass)
    .attr("data-slot", "built-in-question-row")
    .children(
      h.div.class("min-w-0 w-full flex-1 space-y-2 py-1").children(
        h.div.class("flex items-start gap-2").children(
          h.p
            .class(
              "min-w-0 flex-1 text-sm leading-relaxed font-medium break-words"
            )
            .children(content.text),
          h.div.class("flex shrink-0 items-center gap-2").children(
            Button(h, {
              variant: "secondary",
              size: "icon-lg",
              class: "size-11",
              onPress: options.onEdit(content.text),
            })
              .attr("aria-label", options.editLabel)
              .attr("title", options.editLabel)
              .children(Icon(h, { icon: Pencil })),
            options.edit === undefined
              ? undefined
              : Button(h, {
                  variant: "secondary",
                  size: "icon-lg",
                  class: "size-11",
                  onPress: options.onReset,
                })
                  .attr("aria-label", options.resetLabel)
                  .attr("title", options.resetLabel)
                  .children(Icon(h, { icon: RotateCcw }))
          )
        ),
        answerList(h, answers),
        options.edit === undefined
          ? undefined
          : h.div
              .class("flex min-w-0 flex-wrap items-center gap-2")
              .children(
                Badge(h, { variant: "outline", class: "shrink-0" }).children(
                  options.editedLabel
                )
              )
      ),
      storedImage ?? builtinImage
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
    questionEdits: {
      query: QuestionEdits,
      args: () => ({}),
    },
    categories: {
      query: Categories,
      args: () => ({}),
    },
    categoria: {
      query: LoadCategoria,
      args: ({ model }) => ({ language: model.language }),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    filter: "",
    appliedFilter: "",
    searching: false,
    shown: PAGE_SIZE,
    undo: null,
  }),
  update: ($, message) =>
    QuestionListMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      PressedEdit: ({ id, label }) =>
        $.emit(QuestionListEvents.RequestedEdit({ id, label })),
      PressedDelete: ({ id }) => {
        const question = customQuestionsOf($.queries.customQuestions).find(
          (candidate) => candidate.id === id
        );
        return question === undefined
          ? $.model
          : $.evolve({
              undo: { kind: "deleted", question },
            }).run(DeleteCustomQuestion.make({ id }));
      },
      PressedReset: ({ id }) => {
        const question = questionEditsOf($.queries.questionEdits).find(
          (edit) => edit.id === id
        );
        return question === undefined
          ? $.model
          : $.evolve({
              undo: { kind: "reset", question },
            }).run(ResetQuestionEdit.make({ id }));
      },
      PressedCreate: () => $.emit(QuestionListEvents.RequestedCreate()),
      OpenedSearch: () =>
        $.evolve({ searching: true }).run(
          HtmlCommand.focus(SearchControl, () => Component.noop)
        ),
      ClosedSearch: () =>
        $.evolve({
          searching: false,
          filter: "",
          appliedFilter: "",
          shown: PAGE_SIZE,
        }),
      UpdatedFilter: ({ value }) =>
        $.evolve({ filter: value, shown: PAGE_SIZE }),
      AppliedFilter: ({ value }) =>
        $.model.appliedFilter === value
          ? $.model
          : $.evolve({ appliedFilter: value, shown: PAGE_SIZE }),
      ShownMore: () => $.evolve({ shown: $.model.shown + PAGE_SIZE }),
      Undone: () => {
        const { undo } = $.model;
        return undo === null
          ? $.model
          : $.evolve({ undo: null }).run(RestoreQuestion.make(undo));
      },
      ClearedUndo: () => $.evolve({ undo: null }),
    }),
  subscriptions: ({ model }) => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          QuestionListMessage.ChangedLanguage({ language })
        )
      )
    ),
    ...(model.filter === model.appliedFilter
      ? []
      : [
          Subscription.make("filter", model.filter, (value) =>
            Stream.fromEffect(Effect.sleep("200 millis")).pipe(
              Stream.map(() => QuestionListMessage.AppliedFilter({ value }))
            )
          ),
        ]),
    ...(model.undo === null
      ? []
      : [
          Subscription.make(
            "undo",
            `${model.undo.kind}:${model.undo.question.id}`,
            () =>
              Stream.fromEffect(Effect.sleep(`${UNDO_MS} millis`)).pipe(
                Stream.map(() => QuestionListMessage.ClearedUndo())
              )
          ),
        ]),
  ],
  view: (h, model) => {
    const { language } = model;
    const { category } = h.props;
    const all = customQuestionsOf(h.queries.customQuestions).toReversed();
    const questions =
      category === undefined
        ? all
        : all.filter((question) => question.categoria === category);
    const edits = questionEditsOf(h.queries.questionEdits);
    const editsById = new Map(edits.map((edit) => [edit.id, edit] as const));
    const categories = categoriesOf(h.queries.categories);
    const editLabel = translate(language, "custom.editQuestion");
    const deleteLabel = translate(language, "custom.delete");
    const builtInQuestions =
      category === undefined
        ? []
        : AsyncResult.match(h.queries.categoria, {
            onInitial: () => [],
            onFailure: () => [],
            onSuccess: ({ value }) => value[category] ?? [],
          });
    const needle = normalizeSearchText(model.appliedFilter);
    const customMatches = questions.filter(
      (question) =>
        needle.length === 0 || storedSearch(question, language).includes(needle)
    );
    const builtInMatches = builtInQuestions.filter(
      (question) =>
        needle.length === 0 ||
        builtInSearch(question, editsById.get(question.id), language).includes(
          needle
        )
    );
    const shownCustom = customMatches.slice(0, model.shown);
    const shownBuiltIns = builtInMatches.slice(0, model.shown);
    const hasMore =
      shownCustom.length < customMatches.length ||
      shownBuiltIns.length < builtInMatches.length;
    const empty = customMatches.length === 0 && builtInMatches.length === 0;

    return h.div.class("contents").children(
      h.section
        .class("flex flex-col gap-4")
        .attr("data-slot", "question-list")
        .children(
          h.div.class("flex items-center gap-2").children(
            h.div
              .class(
                cn("min-w-0 flex-1", model.searching ? "" : "hidden md:block")
              )
              .children(
                Input(h, {
                  element: h.input.ref(SearchControl),
                  value: model.filter,
                  onUpdate: ({ value }) =>
                    QuestionListMessage.UpdatedFilter({ value }),
                })
                  .attr("type", "search")
                  .attr(
                    "placeholder",
                    translate(language, "custom.filterQuestions")
                  )
                  .attr(
                    "aria-label",
                    translate(language, "custom.filterQuestions")
                  )
              ),
            h.div
              .class(
                cn(
                  "flex min-w-0 items-center gap-2",
                  model.searching ? "md:flex-none" : "flex-1 md:flex-none"
                )
              )
              .children(
                h.div
                  .class(
                    cn(
                      "flex-1 md:flex-none",
                      model.searching ? "hidden md:block" : ""
                    )
                  )
                  .children(
                    Button(h, {
                      class: "w-full md:w-auto",
                      onPress: QuestionListMessage.PressedCreate(),
                    }).children(
                      translate(language, "custom.openCreateQuestion")
                    )
                  ),
                Button(h, {
                  variant: "outline",
                  size: "icon",
                  class: "md:hidden",
                  onPress: model.searching
                    ? QuestionListMessage.ClosedSearch()
                    : QuestionListMessage.OpenedSearch(),
                })
                  .attr(
                    "aria-label",
                    translate(
                      language,
                      model.searching
                        ? "common.cancel"
                        : "custom.filterQuestions"
                    )
                  )
                  .children(Icon(h, { icon: model.searching ? X : Search }))
              )
          ),
          ...(empty
            ? [
                h.p
                  .class("text-muted-foreground text-sm")
                  .children(
                    translate(
                      language,
                      needle.length === 0
                        ? "custom.emptyTitle"
                        : "custom.noMatches"
                    )
                  ),
              ]
            : [
                ...shownCustom.map((question, index) =>
                  h.div.key(`custom-${question.id}`).children(
                    index > 0 ? Separator(h, { class: "mb-3" }) : undefined,
                    QuestionRow(h, {
                      question,
                      language,
                      categoryName: labelOf(
                        categories,
                        question.categoria,
                        language
                      ),
                      editLabel,
                      deleteLabel,
                      showCategory: category === undefined,
                      onEdit: (label) =>
                        QuestionListMessage.PressedEdit({
                          id: question.id,
                          label,
                        }),
                      onDelete: QuestionListMessage.PressedDelete({
                        id: question.id,
                      }),
                    })
                  )
                ),
                ...shownBuiltIns.map((question, index) =>
                  h.div.key(`builtin-${question.id}`).children(
                    shownCustom.length + index > 0
                      ? Separator(h, { class: "mb-3" })
                      : undefined,
                    BuiltInRow(h, {
                      question,
                      categoria: category ?? "",
                      edit: editsById.get(question.id),
                      language,
                      editedLabel: translate(language, "custom.edited"),
                      editLabel,
                      resetLabel: translate(language, "custom.reset"),
                      onEdit: (label) =>
                        QuestionListMessage.PressedEdit({
                          id: question.id,
                          label,
                        }),
                      onReset: QuestionListMessage.PressedReset({
                        id: question.id,
                      }),
                    })
                  )
                ),
              ]),
          hasMore
            ? Button(h, {
                variant: "outline",
                onPress: QuestionListMessage.ShownMore(),
              }).children(translate(language, "custom.showMore"))
            : undefined
        ),
      model.undo === null
        ? undefined
        : h.div
            .class(
              "bg-popover text-popover-foreground fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl border px-3 py-2 shadow-lg"
            )
            .attr("role", "status")
            .children(
              h.span
                .class("min-w-0 flex-1 text-sm")
                .children(
                  translate(
                    language,
                    model.undo.kind === "deleted"
                      ? "custom.questionDeleted"
                      : "custom.editReverted"
                  )
                ),
              Button(h, {
                variant: "outline",
                size: "sm",
                onPress: QuestionListMessage.Undone(),
              }).children(translate(language, "common.undo")),
              Button(h, {
                variant: "ghost",
                size: "icon-sm",
                onPress: QuestionListMessage.ClearedUndo(),
              })
                .attr("aria-label", translate(language, "common.dismiss"))
                .children(Icon(h, { icon: X }))
            )
    );
  },
});

export const QuestionList = Component.provide(QuestionListBase, [
  DeleteCustomQuestion.layer,
  ResetQuestionEdit.layer,
  RestoreQuestion.layer,
]);
