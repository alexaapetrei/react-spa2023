import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import type { UiStruct } from "@effect/ui";
import { Field, Form, makeToggleGroup } from "@effect/ui-kit";
import { Html, HtmlCommand } from "@effect/ui/html";
import { Check, ImagePlus, Plus, Trash2, X } from "@lucide/icons";
import { Effect, Exit, Schema, Stream } from "effect";

import {
  I18n,
  currentLanguage,
  languageLabels,
  translate,
} from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import type { UserDataShape } from "@/app/services/user-data.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/ui/card.ts";
import { Icon } from "@/app/ui/icon.ts";
import { StoredImage } from "@/app/ui/image.ts";
import { Input } from "@/app/ui/input.ts";
import { labelClass } from "@/app/ui/label.ts";
import { Select } from "@/app/ui/select.ts";
import { textareaClass } from "@/app/ui/textarea.ts";
import { CATEGORY_IDS, categoryLabel } from "@/lib/categories";
import {
  MAX_ANSWERS,
  MIN_ANSWERS,
  draftFromStored,
  validateDraft,
} from "@/lib/db/custom-question-codec";
import { getMedia, putMedia } from "@/lib/db/media";
import { LANGUAGES, isRecord } from "@/lib/db/types";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "@/lib/db/types";

const MAX_IMAGE_WIDTH = 1024;
const MAX_UNOPTIMIZED_BYTES = 256_000;
const FIRST_CATEGORY = CATEGORY_IDS[0] ?? "a";
const QUESTION_TABS_LABEL = "Question content language";
const ANSWER_TABS_LABEL = "Answers content language";
const CATEGORY_CONTROL_ID = "custom-question-category";

const isMediaId = (value: unknown): value is MediaId =>
  typeof value === "string" && value.length > 0;

const MediaIdSchema = Schema.declare(isMediaId);

const LocalizedText = Schema.Record(Schema.Literals(LANGUAGES), Schema.String);

const ContentFields = Schema.Struct({
  text: LocalizedText,
  imageId: Schema.NullOr(MediaIdSchema),
});

interface ContentFields {
  readonly text: Record<Language, string>;
  readonly imageId: MediaId | null;
}

const QuestionFields = Schema.Struct({
  editingId: Schema.NullOr(Schema.String),
  categoria: Schema.String,
  question: ContentFields,
  answers: Schema.Array(ContentFields),
  correct: Schema.Array(Schema.String),
});

type QuestionFields = typeof QuestionFields.Type;

const isDraft = (value: unknown): value is CustomQuestionDraft =>
  isRecord(value) &&
  typeof value.categoria === "string" &&
  isRecord(value.q) &&
  isRecord(value.ans) &&
  Array.isArray(value.correct);

const QuestionFormProps = Schema.Struct({
  questionId: Schema.optional(Schema.String),
  draft: Schema.optional(Schema.declare(isDraft)),
});

type QuestionFormProps = typeof QuestionFormProps.Type;

const SaveQuestionArgs = Schema.Struct({
  editingId: Schema.NullOr(Schema.String),
  categoria: Schema.String,
  question: ContentFields,
  answers: Schema.Array(ContentFields),
  correct: Schema.Array(Schema.String),
});

type SaveQuestionArgs = typeof SaveQuestionArgs.Type;

const QuestionFormMessage = UiSchema.TaggedEnum({
  ChangedUiLanguage: { language: Schema.Literals(LANGUAGES) },
  PickedContentLanguage: { language: Schema.Literals(LANGUAGES) },
  RequestedOpenCategory: {},
  RequestedCloseCategory: {},
  PickedCategory: { categoria: Schema.String },
  UpdatedQuestionText: { value: Schema.String },
  UpdatedAnswerText: { index: Schema.Number, value: Schema.String },
  PressedAddAnswer: {},
  PressedRemoveAnswer: { index: Schema.Number },
  ToggledCorrectAnswer: { key: Schema.String },
  ChoseImage: {
    slot: Schema.String,
    files: Schema.Array(Schema.instanceOf(File)),
  },
  RemovedImage: { slot: Schema.String },
  SucceededUploadImage: { slot: Schema.String, imageId: MediaIdSchema },
  FailedUploadImage: { slot: Schema.String },
  LoadedSource: { fields: QuestionFields },
  FailedLoadSource: { reason: Schema.String },
  SubmittedForm: {},
  SucceededSaveQuestion: { id: Schema.String },
  FailedSaveQuestion: { reason: Schema.String },
  PressedCancelEdit: {},
});

export { QuestionFormMessage };

const QuestionFormEvents = UiSchema.TaggedEnum({
  Saved: { id: Schema.String },
  Cancelled: {},
});

export { QuestionFormEvents };

const keyAt = (index: number): string => String.fromCodePoint(97 + index);

const shiftAnswerKey = (correctKey: string, removedKey: string): string => {
  const code = correctKey.codePointAt(0) ?? 0;
  const removed = removedKey.codePointAt(0) ?? 0;
  return String.fromCodePoint(code > removed ? code - 1 : code);
};

const fullText = (
  text: Partial<Record<Language, string>>
): Record<Language, string> => ({
  ro: text.ro ?? "",
  en: text.en ?? "",
  de: text.de ?? "",
  hu: text.hu ?? "",
});

const emptyContent = (): ContentFields => ({
  text: { ro: "", en: "", de: "", hu: "" },
  imageId: null,
});

const emptyAnswers = (): ContentFields[] => [emptyContent(), emptyContent()];

const hasText = (text: Partial<Record<Language, string>>): boolean =>
  LANGUAGES.some((language) => (text[language] ?? "").trim().length > 0);

const hasDraftContent = (content: CustomQuestionContent): boolean =>
  hasText(content.text) || content.image !== undefined;

const hasFields = (content: ContentFields): boolean =>
  hasText(content.text) || content.imageId !== null;

const invalidDraftKey = (draft: CustomQuestionDraft): string => {
  if (draft.categoria.trim().length === 0) {
    return "custom.errors.category";
  }
  if (!hasDraftContent(draft.q)) {
    return "custom.errors.question";
  }
  const answers = Object.values(draft.ans);
  if (answers.length < MIN_ANSWERS || answers.length > MAX_ANSWERS) {
    return "custom.errors.answers";
  }
  if (answers.some((answer) => !hasDraftContent(answer))) {
    return "custom.errors.answers";
  }
  if (draft.correct.length === 0) {
    return "custom.errors.correct";
  }
  return "custom.errors.answers";
};

const validationIssue = (draft: CustomQuestionDraft): string | null => {
  try {
    validateDraft(draft);
    return null;
  } catch {
    return invalidDraftKey(draft);
  }
};

const optimizeImage = async (file: File): Promise<Blob> => {
  if (typeof createImageBitmap !== "function") {
    return file;
  }
  if (file.type === "image/gif" || file.type === "image/svg+xml") {
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width);
    if (scale === 1 && file.size <= MAX_UNOPTIMIZED_BYTES) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      return file;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const { promise, resolve } = Promise.withResolvers<Blob | null>();
    canvas.toBlob(resolve, "image/webp", 0.82);
    const optimized = await promise;
    return optimized ?? file;
  } finally {
    bitmap.close();
  }
};

const imageBlob = (imageId: MediaId | null): Effect.Effect<Blob | null> =>
  imageId === null
    ? Effect.succeed(null)
    : Effect.promise(async () => {
        try {
          return (await getMedia(imageId)) ?? null;
        } catch {
          return null;
        }
      });

const imageIdOf = (image: Blob | undefined): Effect.Effect<MediaId | null> =>
  image === undefined
    ? Effect.succeed(null)
    : Effect.promise(async () => {
        try {
          return await putMedia(image);
        } catch {
          return null;
        }
      });

const contentFields = (
  content: CustomQuestionContent
): Effect.Effect<ContentFields> =>
  Effect.gen(function* contentWithImage() {
    const imageId = yield* imageIdOf(content.image);
    return { text: fullText(content.text), imageId };
  });

const draftContent = (
  content: ContentFields
): Effect.Effect<CustomQuestionContent> =>
  Effect.gen(function* contentWithBlob() {
    const image = yield* imageBlob(content.imageId);
    const value: CustomQuestionContent = { text: content.text };
    if (image !== null) {
      value.image = image;
    }
    return value;
  });

const fieldsFromDraft = (
  draft: CustomQuestionDraft,
  editingId: string | null
): Effect.Effect<QuestionFields> =>
  Effect.gen(function* draftFields() {
    const entries = Object.entries(draft.ans).toSorted(([left], [right]) =>
      left.localeCompare(right)
    );
    const remapped = new Map(
      entries.map(([key], index) => [key, keyAt(index)] as const)
    );
    const answers: ContentFields[] = [];
    for (const [, answer] of entries) {
      answers.push(yield* contentFields(answer));
    }
    const question = yield* contentFields(draft.q);
    const padding =
      answers.length >= MIN_ANSWERS
        ? []
        : Array.from({ length: MIN_ANSWERS - answers.length }, () =>
            emptyContent()
          );
    return {
      editingId,
      categoria: draft.categoria,
      question,
      answers: [...answers, ...padding],
      correct: draft.correct.flatMap((key) => {
        const mapped = remapped.get(key);
        return mapped === undefined ? [] : [mapped];
      }),
    };
  });

const saveQuestion = (
  userData: UserDataShape,
  args: SaveQuestionArgs
): Effect.Effect<typeof QuestionFormMessage.Type> =>
  Effect.gen(function* saveDraft() {
    const populated = args.answers
      .map((answer, index) => ({ answer, key: keyAt(index) }))
      .filter(({ answer }) => hasFields(answer));
    const question = yield* draftContent(args.question);
    const answers: Record<string, CustomQuestionContent> = {};
    for (const { answer, key } of populated) {
      answers[key] = yield* draftContent(answer);
    }
    const draft: CustomQuestionDraft = {
      categoria: args.categoria,
      correct: args.correct.filter((key) =>
        populated.some((item) => item.key === key)
      ),
      q: question,
      ans: answers,
    };
    if (args.editingId !== null) {
      draft.id = args.editingId;
    }
    const issue = validationIssue(draft);
    if (issue !== null) {
      return QuestionFormMessage.FailedSaveQuestion({ reason: issue });
    }
    const outcome = yield* Effect.exit(userData.saveCustomQuestion(draft));
    return Exit.isSuccess(outcome)
      ? QuestionFormMessage.SucceededSaveQuestion({ id: outcome.value.id })
      : QuestionFormMessage.FailedSaveQuestion({
          reason: "custom.errors.storage",
        });
  });

class SaveCustomQuestion extends Command.Service<SaveCustomQuestion>()(
  "customQuestions/SaveCustomQuestion",
  { args: SaveQuestionArgs, success: QuestionFormMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildQuestionSaver() {
      const userData = yield* UserData;
      return (args: SaveQuestionArgs) => saveQuestion(userData, args);
    })
  );
}

const UploadQuestionImage = Command.make(
  "customQuestions/UploadQuestionImage",
  {
    args: { slot: Schema.String, file: Schema.instanceOf(File) },
    mode: "switch",
  },
  ({ slot, file }: { readonly slot: string; readonly file: File }) =>
    Effect.promise(async () => {
      try {
        const optimized = await optimizeImage(file);
        const imageId = await putMedia(optimized);
        return QuestionFormMessage.SucceededUploadImage({ slot, imageId });
      } catch {
        return QuestionFormMessage.FailedUploadImage({ slot });
      }
    })
);

const loadSource = (
  props: QuestionFormProps
): Effect.Effect<QuestionFields, string, UserData> =>
  Effect.gen(function* loadFields() {
    if (props.draft !== undefined) {
      return yield* fieldsFromDraft(props.draft, props.draft.id ?? null);
    }
    const { questionId } = props;
    if (questionId === undefined) {
      return yield* Effect.fail("custom.errors.storage");
    }
    const userData = yield* UserData;
    const snapshots = yield* userData.customQuestions.pipe(
      Stream.take(1),
      Stream.runCollect
    );
    const stored = (snapshots[0] ?? []).find(
      (question) => question.id === questionId
    );
    if (stored === undefined) {
      return yield* Effect.fail("custom.errors.storage");
    }
    const draft = yield* Effect.promise(async () => {
      try {
        return await draftFromStored(stored);
      } catch {
        return null;
      }
    });
    if (draft === null) {
      return yield* Effect.fail("custom.errors.storage");
    }
    return yield* fieldsFromDraft(draft, stored.id);
  });

const loadMessage = (
  props: QuestionFormProps
): Effect.Effect<typeof QuestionFormMessage.Type, never, UserData> =>
  loadSource(props).pipe(
    Effect.match({
      onFailure: (reason) => QuestionFormMessage.FailedLoadSource({ reason }),
      onSuccess: (fields) => QuestionFormMessage.LoadedSource({ fields }),
    })
  );

const PreviewMessage = UiSchema.TaggedEnum({
  ChangedMediaUrl: { url: Schema.NullOr(Schema.String) },
});

const QuestionImagePreview = Html.component({
  name: "QuestionImagePreview",
  props: Schema.Struct({ imageId: MediaIdSchema, class: Schema.String }),
  model: Schema.Struct({ url: Schema.NullOr(Schema.String) }),
  message: PreviewMessage,
}).make({
  init: () => ({ url: null }),
  update: ($, message) =>
    PreviewMessage.match(message, {
      ChangedMediaUrl: ({ url }) => $.evolve({ url }),
    }),
  subscriptions: ({ props }) => [
    Subscription.make("mediaUrl", props.imageId, (imageId) =>
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.mediaUrl(imageId)),
        Stream.map((url) =>
          PreviewMessage.ChangedMediaUrl({ url: url ?? null })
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

interface ImageFieldOptions<Msg> {
  readonly slot: string;
  readonly imageId: MediaId | null;
  readonly label: string;
  readonly errorLabel: string;
  readonly processingLabel: string;
  readonly removeLabel: string;
  readonly uploading: boolean;
  readonly failed: boolean;
  readonly onChoose: (files: readonly File[]) => Msg;
  readonly onRemove: Msg;
}

const ImageField = <Msg>(h: Html.H<Msg>, options: ImageFieldOptions<Msg>) =>
  h.div.class("space-y-1").children(
    h.div.class("flex flex-wrap items-center gap-2").children(
      h.label
        .class(
          "border-input bg-background text-foreground hover:bg-accent focus-within:ring-ring/50 inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors focus-within:ring-2"
        )
        .children(
          Icon(h, { icon: ImagePlus, class: "size-4" }),
          options.label,
          h.input
            .attr("type", "file")
            .attr("accept", "image/*")
            .class("sr-only")
            .value("")
            .on("change", ({ files }) => options.onChoose(files))
        ),
      options.imageId === null
        ? undefined
        : QuestionImagePreview(h, {
            key: `${options.slot}-${options.imageId}`,
            props: {
              imageId: options.imageId,
              class:
                "border-border bg-muted/40 h-12 max-w-24 rounded border object-contain shadow-none",
            },
          }),
      options.imageId === null
        ? undefined
        : Button(h, {
            variant: "ghost",
            size: "icon-sm",
            onPress: options.onRemove,
          })
            .attr("aria-label", options.removeLabel)
            .attr("title", options.removeLabel)
            .children(Icon(h, { icon: Trash2 }))
    ),
    options.uploading
      ? h.p
          .class("text-muted-foreground text-xs")
          .children(options.processingLabel)
      : undefined,
    options.failed
      ? h.p
          .class("text-destructive text-xs")
          .attr("role", "alert")
          .children(options.errorLabel)
      : undefined
  );

interface LanguageToggleOptions<Msg> {
  readonly label: string;
  readonly language: Language;
  readonly onChange: (language: Language) => Msg;
}

const ContentLanguage = makeToggleGroup({ value: Schema.Literals(LANGUAGES) });

const LanguageToggle = <Msg>(
  h: Html.H<Msg>,
  options: LanguageToggleOptions<Msg>
) =>
  ContentLanguage(h, {
    key: options.label,
    props: {
      value: [options.language],
      items: LANGUAGES.map((value) => ({ value })),
    },
    onEmit: ({ value }) => {
      const [language] = value;
      return language === undefined ? undefined : options.onChange(language);
    },
    view: (toggleGroup) =>
      toggleGroup
        .root(
          h.div.class("flex flex-wrap gap-1").attr("aria-label", options.label)
        )
        .children(
          ...LANGUAGES.map((code) =>
            toggleGroup
              .item({
                element: h.button.class(
                  buttonVariants({
                    variant: code === options.language ? "secondary" : "ghost",
                    size: "sm",
                  })
                ),
                value: code,
              })
              .children(languageLabels[code])
          )
        ),
  });

type InvalidField = "category" | "question" | "answers";

const invalidFieldOf = (error: string | null): InvalidField | null => {
  if (error === "custom.errors.category") {
    return "category";
  }
  if (error === "custom.errors.question") {
    return "question";
  }
  if (error === "custom.errors.answers" || error === "custom.errors.correct") {
    return "answers";
  }
  return null;
};

const CategoryControl = Html.ref("QuestionFormCategory", "button");
const QuestionControl = Html.ref("QuestionFormQuestion", "textarea");
const AnswerControl = Html.ref("QuestionFormAnswer", "input");

const focusCommand = (field: InvalidField) => {
  if (field === "category") {
    return HtmlCommand.focus(CategoryControl, () => Component.noop);
  }
  if (field === "question") {
    return HtmlCommand.focus(QuestionControl, () => Component.noop);
  }
  return HtmlCommand.focus(AnswerControl.at(0), () => Component.noop);
};

const QuestionFormModel = Schema.Struct({
  editingId: Schema.NullOr(Schema.String),
  categoria: Schema.String,
  language: Schema.Literals(LANGUAGES),
  uiLanguage: Schema.Literals(LANGUAGES),
  question: ContentFields,
  answers: Schema.Array(ContentFields),
  correct: Schema.Array(Schema.String),
  error: Schema.NullOr(Schema.String),
  status: Schema.Literals(["idle", "saving", "saved"]),
  uploadingSlot: Schema.NullOr(Schema.String),
  imageErrorSlot: Schema.NullOr(Schema.String),
  categoryOpen: Schema.Boolean,
  sourceLoaded: Schema.Boolean,
});

type QuestionFormModel = typeof QuestionFormModel.Type;

const resetFields = () =>
  ({
    editingId: null,
    categoria: FIRST_CATEGORY,
    question: emptyContent(),
    answers: emptyAnswers(),
    correct: [] as string[],
    error: null,
    uploadingSlot: null,
    imageErrorSlot: null,
  }) satisfies UiStruct.EvolveFields<QuestionFormModel>;

const QuestionFormBase = Html.component({
  name: "QuestionForm",
  props: QuestionFormProps,
  model: QuestionFormModel,
  message: QuestionFormMessage,
  events: QuestionFormEvents,
}).make({
  init: () => ({
    ...resetFields(),
    language: "ro",
    uiLanguage: currentLanguage(),
    status: "idle",
    categoryOpen: false,
    sourceLoaded: false,
  }),
  update: ($, message) =>
    QuestionFormMessage.match(message, {
      ChangedUiLanguage: ({ language }) => $.evolve({ uiLanguage: language }),
      PickedContentLanguage: ({ language }) => $.evolve({ language }),
      RequestedOpenCategory: () => $.evolve({ categoryOpen: true }),
      RequestedCloseCategory: () => $.evolve({ categoryOpen: false }),
      PickedCategory: ({ categoria }) =>
        $.evolve({ categoria, categoryOpen: false }),
      UpdatedQuestionText: ({ value }) => {
        const { language } = $.model;
        return $.evolve({
          question: (question) => ({
            ...question,
            text: { ...question.text, [language]: value },
          }),
        });
      },
      UpdatedAnswerText: ({ index, value }) => {
        const { language } = $.model;
        return $.evolve({
          answers: (answers) =>
            answers.map((answer, position) =>
              position === index
                ? {
                    ...answer,
                    text: { ...answer.text, [language]: value },
                  }
                : answer
            ),
        });
      },
      PressedAddAnswer: () =>
        $.model.answers.length >= MAX_ANSWERS
          ? $.model
          : $.evolve({ answers: [...$.model.answers, emptyContent()] }),
      PressedRemoveAnswer: ({ index }) => {
        const removed = keyAt(index);
        if (
          $.model.answers.length <= MIN_ANSWERS ||
          index < 0 ||
          index >= $.model.answers.length
        ) {
          return $.model;
        }
        return $.evolve({
          answers: $.model.answers.filter((_, position) => position !== index),
          correct: $.model.correct
            .filter((key) => key !== removed)
            .map((key) => shiftAnswerKey(key, removed)),
        });
      },
      ToggledCorrectAnswer: ({ key }) =>
        $.evolve({
          correct: (keys) =>
            keys.includes(key)
              ? keys.filter((item) => item !== key)
              : [...keys, key],
        }),
      ChoseImage: ({ slot, files }) => {
        const [file] = files;
        if (file === undefined) {
          return $.model;
        }
        if (!file.type.startsWith("image/")) {
          return $.evolve({ imageErrorSlot: slot });
        }
        return $.evolve({ uploadingSlot: slot, imageErrorSlot: null }).run(
          UploadQuestionImage.make({ slot, file })
        );
      },
      RemovedImage: ({ slot }) =>
        slot === "question"
          ? $.evolve({
              imageErrorSlot: null,
              question: (question) => ({ ...question, imageId: null }),
            })
          : $.evolve({
              imageErrorSlot: null,
              answers: (answers) =>
                answers.map((answer, index) =>
                  keyAt(index) === slot ? { ...answer, imageId: null } : answer
                ),
            }),
      SucceededUploadImage: ({ slot, imageId }) => {
        if (slot === "question") {
          return $.evolve({
            uploadingSlot: null,
            imageErrorSlot: null,
            question: (question) => ({ ...question, imageId }),
          });
        }
        return $.evolve({
          uploadingSlot: null,
          imageErrorSlot: null,
          answers: (answers) =>
            answers.map((answer, index) =>
              keyAt(index) === slot ? { ...answer, imageId } : answer
            ),
        });
      },
      FailedUploadImage: ({ slot }) =>
        $.evolve({ uploadingSlot: null, imageErrorSlot: slot }),
      LoadedSource: ({ fields }) =>
        $.evolve({
          editingId: fields.editingId,
          categoria: fields.categoria,
          question: fields.question,
          answers: fields.answers,
          correct: fields.correct,
          error: null,
          status: "idle",
          sourceLoaded: true,
        }),
      FailedLoadSource: ({ reason }) =>
        $.evolve({ status: "idle", error: reason, sourceLoaded: true }),
      SubmittedForm: () =>
        $.model.status === "saving"
          ? $.model
          : $.evolve({ status: "saving", error: null }).run(
              SaveCustomQuestion.make({
                editingId: $.model.editingId,
                categoria: $.model.categoria,
                question: $.model.question,
                answers: $.model.answers,
                correct: $.model.correct,
              })
            ),
      SucceededSaveQuestion: ({ id }) =>
        $.evolve({
          ...resetFields(),
          status: "saved",
        }).emit(QuestionFormEvents.Saved({ id })),
      FailedSaveQuestion: ({ reason }) => {
        const failed = $.evolve({ status: "idle", error: reason });
        const field = invalidFieldOf(reason);
        return field === null ? failed : failed.run(focusCommand(field));
      },
      PressedCancelEdit: () =>
        $.evolve({
          ...resetFields(),
          status: "idle",
        }).emit(QuestionFormEvents.Cancelled()),
    }),
  subscriptions: ({ model, props }) => [
    (props.draft !== undefined || props.questionId !== undefined) &&
      !model.sourceLoaded &&
      Subscription.make(
        "source",
        props.draft === undefined ? (props.questionId ?? null) : "draft",
        () => Stream.fromEffect(loadMessage(props))
      ),
    Subscription.make(
      "uiLanguage",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          QuestionFormMessage.ChangedUiLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const t = (key: string): string => translate(model.uiLanguage, key);
    const categoryItems = CATEGORY_IDS.map((id) => ({
      value: id,
      label: categoryLabel(id),
    }));
    const editing = model.editingId !== null;
    const invalidField = invalidFieldOf(model.error);
    const errorText = (field: InvalidField): string =>
      invalidField === field && model.error !== null ? t(model.error) : "";

    return Card(h).children(
      CardHeader(h).children(
        CardTitle(h, { class: "text-base" }).children(
          editing ? t("custom.editQuestion") : t("custom.newQuestion")
        ),
        CardDescription(h).children(t("custom.newQuestionHint"))
      ),
      CardContent(h).children(
        Form(h, {
          onEmit: () => QuestionFormMessage.SubmittedForm(),
          view: (form) =>
            form.root(h.form.class("space-y-5")).children(
              Field(h, {
                key: "category",
                props: {
                  id: CATEGORY_CONTROL_ID,
                  invalid: invalidField === "category",
                },
                view: (field) =>
                  field.root(h.div.class("space-y-2")).children(
                    field
                      .label(h.label.class(labelClass))
                      .children(t("custom.category")),
                    Select(h, {
                      key: "category",
                      element: field.control(h.button.ref(CategoryControl)),
                      class: "w-full",
                      props: {
                        id: CATEGORY_CONTROL_ID,
                        open: model.categoryOpen,
                        value: model.categoria,
                        items: categoryItems,
                      },
                      onRequestOpen: () =>
                        QuestionFormMessage.RequestedOpenCategory(),
                      onRequestClose: () =>
                        QuestionFormMessage.RequestedCloseCategory(),
                      onPicked: (value) =>
                        QuestionFormMessage.PickedCategory({
                          categoria: value,
                        }),
                    }),
                    field
                      .error(h.p.class("text-destructive text-sm"))
                      ?.children(errorText("category"))
                  ),
              }),
              Field(h, {
                key: "question",
                props: { invalid: invalidField === "question" },
                view: (field) =>
                  field.root(h.div.class("space-y-2")).children(
                    field
                      .label(h.label.class(labelClass))
                      .children(t("custom.question")),
                    LanguageToggle(h, {
                      label: QUESTION_TABS_LABEL,
                      language: model.language,
                      onChange: (language) =>
                        QuestionFormMessage.PickedContentLanguage({ language }),
                    }),
                    field.control(
                      h.textarea
                        .ref(QuestionControl)
                        .class(textareaClass)
                        .attr("data-slot", "textarea")
                        .attr("placeholder", t("custom.questionPlaceholder"))
                        .attr("rows", "3")
                        .value(model.question.text[model.language])
                        .on("input", ({ value }) =>
                          QuestionFormMessage.UpdatedQuestionText({ value })
                        )
                    ),
                    ImageField(h, {
                      slot: "question",
                      imageId: model.question.imageId,
                      label: t("custom.addImage"),
                      errorLabel: t("custom.errors.image"),
                      processingLabel: t("custom.processingImage"),
                      removeLabel: t("custom.removeImage"),
                      uploading: model.uploadingSlot === "question",
                      failed: model.imageErrorSlot === "question",
                      onChoose: (files) =>
                        QuestionFormMessage.ChoseImage({
                          slot: "question",
                          files,
                        }),
                      onRemove: QuestionFormMessage.RemovedImage({
                        slot: "question",
                      }),
                    }),
                    field
                      .error(h.p.class("text-destructive text-sm"))
                      ?.children(errorText("question"))
                  ),
              }),
              Field(h, {
                key: "answers",
                props: {
                  invalid: invalidField === "answers",
                  described: true,
                },
                view: (field) =>
                  field.root(h.div.class("space-y-2")).children(
                    h.div
                      .class("flex items-center justify-between")
                      .children(
                        field
                          .legend(h.div.class(labelClass))
                          .children(t("custom.answers")),
                        h.span
                          .class("text-muted-foreground text-xs")
                          .children(`${model.answers.length}/${MAX_ANSWERS}`)
                      ),
                    field
                      .description(h.p.class("text-muted-foreground text-xs"))
                      .children(t("custom.answersHint")),
                    LanguageToggle(h, {
                      label: ANSWER_TABS_LABEL,
                      language: model.language,
                      onChange: (language) =>
                        QuestionFormMessage.PickedContentLanguage({ language }),
                    }),
                    field.group(h.div.class("space-y-3")).children(
                      ...model.answers.map((answer, index) => {
                        const key = keyAt(index);
                        const letter = key.toUpperCase();
                        const placeholder = translate(
                          model.uiLanguage,
                          "custom.answerPlaceholder",
                          { letter }
                        );
                        const correct = model.correct.includes(key);
                        return h.div
                          .class(
                            "border-border dark:bg-muted/30 space-y-2 rounded-lg border p-3"
                          )
                          .attrs({ role: "group", "aria-label": placeholder })
                          .children(
                            h.div.class("flex items-center gap-2").children(
                              h.label
                                .class("flex min-w-0 flex-1 items-center gap-2")
                                .children(
                                  h.span
                                    .class(
                                      "w-7 shrink-0 text-sm font-bold uppercase"
                                    )
                                    .children(`${key}.`),
                                  h.span.class("sr-only").children(placeholder),
                                  Input(h, {
                                    element: field.member(
                                      h.input.ref(AnswerControl.at(index))
                                    ),
                                    value: answer.text[model.language],
                                    onUpdate: ({ value }) =>
                                      QuestionFormMessage.UpdatedAnswerText({
                                        index,
                                        value,
                                      }),
                                  }).attr("placeholder", placeholder)
                                ),
                              Button(h, {
                                variant: correct ? "default" : "outline",
                                size: "icon",
                                onPress:
                                  QuestionFormMessage.ToggledCorrectAnswer({
                                    key,
                                  }),
                              })
                                .attr(
                                  "aria-pressed",
                                  correct ? "true" : "false"
                                )
                                .attr("aria-label", t("custom.markCorrect"))
                                .children(Icon(h, { icon: Check })),
                              model.answers.length > MIN_ANSWERS
                                ? Button(h, {
                                    variant: "ghost",
                                    size: "icon",
                                    onPress:
                                      QuestionFormMessage.PressedRemoveAnswer({
                                        index,
                                      }),
                                  })
                                    .attr(
                                      "aria-label",
                                      t("custom.removeAnswer")
                                    )
                                    .children(Icon(h, { icon: Trash2 }))
                                : undefined
                            ),
                            ImageField(h, {
                              slot: key,
                              imageId: answer.imageId,
                              label: t("custom.addImage"),
                              errorLabel: t("custom.errors.image"),
                              processingLabel: t("custom.processingImage"),
                              removeLabel: t("custom.removeImage"),
                              uploading: model.uploadingSlot === key,
                              failed: model.imageErrorSlot === key,
                              onChoose: (files) =>
                                QuestionFormMessage.ChoseImage({
                                  slot: key,
                                  files,
                                }),
                              onRemove: QuestionFormMessage.RemovedImage({
                                slot: key,
                              }),
                            })
                          );
                      })
                    ),
                    model.answers.length < MAX_ANSWERS
                      ? Button(h, {
                          variant: "outline",
                          onPress: QuestionFormMessage.PressedAddAnswer(),
                        }).children(
                          Icon(h, { icon: Plus }),
                          t("custom.addAnswer")
                        )
                      : undefined,
                    field
                      .error(h.p.class("text-destructive text-sm"))
                      ?.children(errorText("answers"))
                  ),
              }),
              model.error === null || invalidField !== null
                ? undefined
                : h.p
                    .class("text-destructive text-sm")
                    .attr("role", "alert")
                    .children(t(model.error)),
              h.div.class("flex items-center gap-3").children(
                Button(h, {
                  props: {
                    type: "submit",
                    disabled: model.status === "saving",
                  },
                }).children(
                  Icon(h, { icon: editing ? Check : Plus }),
                  editing ? t("custom.update") : t("custom.save")
                ),
                editing
                  ? Button(h, {
                      variant: "outline",
                      onPress: QuestionFormMessage.PressedCancelEdit(),
                    }).children(Icon(h, { icon: X }), t("custom.cancelEdit"))
                  : undefined,
                model.status === "saved"
                  ? h.span
                      .class("text-xs text-green-600")
                      .children(t("custom.saved"))
                  : undefined
              )
            ),
        })
      )
    );
  },
});

export const QuestionForm = Component.provide(QuestionFormBase, [
  SaveCustomQuestion.layer,
]);
