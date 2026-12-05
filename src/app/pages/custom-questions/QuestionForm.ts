import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import type { UiStruct } from "@effect/ui";
import { Field, Form, makeToggleGroup } from "@effect/ui-kit";
import { Html, HtmlCommand } from "@effect/ui/html";
import { Check, ImagePlus, Plus, Trash2, X } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Exit, Schema, Stream } from "effect";

import { StoredMediaImage } from "@/app/components/StoredMediaImage.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import {
  I18n,
  currentLanguage,
  languageLabels,
  translate,
} from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import type { UserDataShape } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Input } from "@/app/ui/input.ts";
import { labelClass } from "@/app/ui/label.ts";
import { Select } from "@/app/ui/select.ts";
import { textareaClass } from "@/app/ui/textarea.ts";
import { CATEGORY_IDS, categoryLabel } from "@/lib/categories";
import { labelFor } from "@/lib/db/categories";
import type { StoredCategory } from "@/lib/db/categories";
import { corpusLanguagesOf } from "@/lib/db/corpus/category-languages";
import { loadCorpus } from "@/lib/db/corpus/corpus";
import {
  MAX_ANSWERS,
  MIN_ANSWERS,
  draftFromStored,
  validateDraft,
  correctKeys,
} from "@/lib/db/custom-question-codec";
import { customQuestionsSnapshot } from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import {
  hasDraftLanguage,
  hasText,
  incompleteTranslation,
  primaryLanguageOfDraft,
} from "@/lib/db/language-policy";
import { getMedia } from "@/lib/db/media";
import { questionEditOf } from "@/lib/db/question-edits";
import { LANGUAGES, isRecord } from "@/lib/db/types";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "@/lib/db/types";
import type { QuizContent } from "@/lib/quiz-types";

import type { QuestionFields } from "./messages.ts";
import { ContentFields, QuestionFormMessage } from "./messages.ts";
import { UploadQuestionImage } from "./upload-image.ts";

const FIRST_CATEGORY = CATEGORY_IDS[0] ?? "a";
const QUESTION_TABS_LABEL = "Question content language";
const ANSWER_TABS_LABEL = "Answers content language";
const CATEGORY_CONTROL_ID = "custom-question-category";
const MAX_IMAGE_BYTES = 1_000_000;

const isDraft = (value: unknown): value is CustomQuestionDraft =>
  isRecord(value) &&
  typeof value.categoria === "string" &&
  isRecord(value.q) &&
  isRecord(value.ans) &&
  Array.isArray(value.correct);

const QuestionFormProps = Schema.Struct({
  questionId: Schema.optional(Schema.String),
  draft: Schema.optional(Schema.declare(isDraft)),
  category: Schema.optional(Schema.String),
});

type QuestionFormProps = typeof QuestionFormProps.Type;

const SaveQuestionArgs = Schema.Struct({
  editingId: Schema.NullOr(Schema.String),
  edited: Schema.Boolean,
  categoria: Schema.String,
  primaryLang: Schema.Literals(LANGUAGES),
  question: ContentFields,
  answers: Schema.Array(ContentFields),
  correct: Schema.Array(Schema.String),
});

type SaveQuestionArgs = typeof SaveQuestionArgs.Type;

export { QuestionFormMessage } from "./messages.ts";

const QuestionFormEvents = UiSchema.TaggedEnum({
  Saved: { id: Schema.String, label: Schema.String },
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

const hasAnyText = (text: Partial<Record<Language, string>>): boolean =>
  LANGUAGES.some((language) => hasText(text[language]));

const hasFields = (content: ContentFields): boolean =>
  hasAnyText(content.text) || content.imageId !== null;

type TypedText = Partial<Record<Language, string>>;

const typedTexts = new WeakMap<ContentFields, TypedText>();

const typedTextOf = (content: ContentFields, language: Language): string =>
  typedTexts.get(content)?.[language] ?? content.text[language];

const typedText = (content: ContentFields): ContentFields["text"] => ({
  ...content.text,
  ...typedTexts.get(content),
});

const withTypedText = (content: ContentFields): ContentFields => ({
  imageId: content.imageId,
  text: typedText(content),
});

const hasTypedFields = (content: ContentFields): boolean =>
  hasFields(withTypedText(content));

const rememberTypedText = (
  content: ContentFields,
  language: Language,
  value: string
): void => {
  typedTexts.set(content, { ...typedTexts.get(content), [language]: value });
};

const carryTypedText = (
  from: ContentFields,
  to: ContentFields
): ContentFields => {
  const typed = typedTexts.get(from);
  if (typed !== undefined) {
    typedTexts.set(to, typed);
  }
  return to;
};

const invalidDraftKey = (draft: CustomQuestionDraft): string => {
  const primaryLang = primaryLanguageOfDraft(draft);
  if (draft.categoria.trim().length === 0) {
    return "custom.errors.category";
  }
  if (!hasDraftLanguage(draft.q, primaryLang, true)) {
    return "custom.errors.question";
  }
  const answers = Object.values(draft.ans);
  if (answers.length < MIN_ANSWERS || answers.length > MAX_ANSWERS) {
    return "custom.errors.answers";
  }
  if (answers.some((answer) => !hasDraftLanguage(answer, primaryLang, true))) {
    return "custom.errors.answers";
  }
  if (incompleteTranslation(draft)) {
    return "custom.errors.translation";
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

const imageIdOf = (
  image: Blob | undefined,
  userData: UserDataShape
): Effect.Effect<MediaId | null> =>
  image === undefined
    ? Effect.succeed(null)
    : Effect.exit(userData.uploadImage(image)).pipe(
        Effect.map((exit) => (Exit.isSuccess(exit) ? exit.value : null))
      );

const contentFields = (
  content: CustomQuestionContent,
  userData: UserDataShape
): Effect.Effect<ContentFields> =>
  Effect.gen(function* contentWithImage() {
    const imageId = yield* imageIdOf(content.image, userData);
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
  editingId: string | null,
  builtIn: boolean,
  userData: UserDataShape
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
      answers.push(yield* contentFields(answer, userData));
    }
    const question = yield* contentFields(draft.q, userData);
    const padding =
      answers.length >= MIN_ANSWERS
        ? []
        : Array.from({ length: MIN_ANSWERS - answers.length }, () =>
            emptyContent()
          );
    return {
      editingId,
      builtIn,
      categoria: draft.categoria,
      primaryLang: draft.primaryLang ?? primaryLanguageOfDraft(draft),
      question,
      answers: [...answers, ...padding],
      correct: draft.correct.flatMap((key) => {
        const mapped = remapped.get(key);
        return mapped === undefined ? [] : [mapped];
      }),
    };
  });

const draftFromArgs = (
  args: SaveQuestionArgs
): Effect.Effect<CustomQuestionDraft> =>
  Effect.gen(function* buildDraft() {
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
      primaryLang:
        args.editingId === null
          ? (LANGUAGES.find(
              (language) => (question.text[language]?.trim() ?? "").length > 0
            ) ?? args.primaryLang)
          : args.primaryLang,
      correct: args.correct.filter((key) =>
        populated.some((item) => item.key === key)
      ),
      q: question,
      ans: answers,
    };
    if (args.editingId !== null) {
      draft.id = args.editingId;
    }
    return draft;
  });

const saveQuestion = (
  userData: UserDataShape,
  args: SaveQuestionArgs
): Effect.Effect<typeof QuestionFormMessage.Type> =>
  Effect.gen(function* saveDraft() {
    const draft = yield* draftFromArgs(args);
    const issue = validationIssue(draft);
    if (issue !== null) {
      return QuestionFormMessage.FailedSaveQuestion({ reason: issue });
    }
    const outcome = yield* Effect.exit(userData.saveCustomQuestion(draft));
    return Exit.isSuccess(outcome)
      ? QuestionFormMessage.SucceededSaveQuestion({
          id: outcome.value.id,
          label: args.question.text[args.primaryLang] ?? "",
        })
      : QuestionFormMessage.FailedSaveQuestion({
          reason: "custom.errors.storage",
        });
  });

const saveEditedQuestion = (
  userData: UserDataShape,
  args: SaveQuestionArgs
): Effect.Effect<typeof QuestionFormMessage.Type> =>
  Effect.gen(function* saveEdit() {
    const draft = yield* draftFromArgs(args);
    const issue = validationIssue(draft);
    if (issue !== null) {
      return QuestionFormMessage.FailedSaveQuestion({ reason: issue });
    }
    const outcome = yield* Effect.exit(userData.saveQuestionEdit(draft));
    return Exit.isSuccess(outcome)
      ? QuestionFormMessage.SucceededSaveQuestion({
          id: outcome.value.id,
          label: args.question.text[args.primaryLang] ?? "",
        })
      : QuestionFormMessage.FailedSaveQuestion({
          reason: "custom.errors.storage",
        });
  });

class SaveQuestion extends Command.Service<SaveQuestion>()(
  "customQuestions/SaveQuestion",
  { args: SaveQuestionArgs, success: QuestionFormMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildQuestionSaver() {
      const userData = yield* UserData;
      return (args: SaveQuestionArgs) =>
        args.edited
          ? saveEditedQuestion(userData, args)
          : saveQuestion(userData, args);
    })
  );
}

const textOf = (content: QuizContent, language: Language): string =>
  typeof content === "string" ? content : (content.text[language] ?? "");

const corpusDraft = async (
  categoria: string,
  questionId: string,
  languages: readonly Language[]
): Promise<CustomQuestionDraft | undefined> => {
  const corpora = await Promise.all(
    languages.map(async (language) => ({
      language,
      corpus: await loadCorpus(language),
    }))
  );
  const found = corpora.flatMap(({ language, corpus }) => {
    const question = (corpus.catego[categoria] ?? []).find(
      (item) => item.id === questionId
    );
    return question === undefined ? [] : [{ language, question }];
  });
  const [first] = found;
  if (first === undefined) {
    return undefined;
  }
  const keys = [
    ...new Set(found.flatMap(({ question }) => Object.keys(question.ans))),
  ].toSorted();
  const q: CustomQuestionContent = { text: {} };
  const ans: Record<string, CustomQuestionContent> = {};
  for (const key of keys) {
    ans[key] = { text: {} };
  }
  for (const { language, question } of found) {
    q.text[language] = textOf(question.q, language);
    for (const key of keys) {
      const answer = question.ans[key];
      const target = ans[key];
      if (target !== undefined) {
        target.text[language] =
          answer === undefined ? "" : textOf(answer, language);
      }
    }
  }
  return {
    categoria,
    primaryLang: languages.includes(currentLanguage())
      ? currentLanguage()
      : first.language,
    correct: correctKeys(first.question.v),
    q,
    ans,
    id: questionId,
  };
};

const loadSource = (
  props: QuestionFormProps
): Effect.Effect<QuestionFields, string, UserData | UserStore> =>
  Effect.gen(function* loadFields() {
    const userData = yield* UserData;
    const store = yield* UserStore;
    if (props.draft !== undefined) {
      return yield* fieldsFromDraft(
        props.draft,
        props.draft.id ?? null,
        false,
        userData
      );
    }
    const { questionId } = props;
    if (questionId === undefined) {
      return yield* Effect.fail("custom.errors.storage");
    }
    const stored = customQuestionsSnapshot(store).find(
      (question) => question.id === questionId
    );
    if (stored !== undefined) {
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
      return yield* fieldsFromDraft(draft, stored.id, false, userData);
    }
    const edit = questionEditOf(store, questionId);
    if (edit !== undefined) {
      const draft = yield* Effect.promise(async () => {
        try {
          return await draftFromStored(edit);
        } catch {
          return null;
        }
      });
      if (draft === null) {
        return yield* Effect.fail("custom.errors.storage");
      }
      return yield* fieldsFromDraft(draft, edit.id, true, userData);
    }
    const requested = props.category?.trim().toLowerCase();
    const categoria =
      requested !== undefined && requested.length > 0
        ? requested
        : (questionId.split("-")[0] ?? "");
    if (categoria.length === 0) {
      return yield* Effect.fail("custom.errors.storage");
    }
    const supported = corpusLanguagesOf(categoria);
    const languages = supported.length === 0 ? [...LANGUAGES] : supported;
    const draft = yield* Effect.promise(
      async () =>
        await corpusDraft(categoria, questionId, languages).catch(() => null)
    );
    if (draft === undefined || draft === null) {
      return yield* Effect.fail("custom.errors.storage");
    }
    return yield* fieldsFromDraft(draft, questionId, true, userData);
  });

const loadMessage = (
  props: QuestionFormProps
): Effect.Effect<
  typeof QuestionFormMessage.Type,
  never,
  UserData | UserStore
> =>
  loadSource(props).pipe(
    Effect.match({
      onFailure: (reason) => QuestionFormMessage.FailedLoadSource({ reason }),
      onSuccess: (fields) => QuestionFormMessage.LoadedSource({ fields }),
    })
  );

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
        : StoredMediaImage(h, {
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
  readonly languages: readonly Language[];
  readonly available?: readonly Language[] | undefined;
  readonly adding?: boolean | undefined;
  readonly onToggleAdd?: (() => Msg) | undefined;
  readonly onAdd?: ((language: Language) => Msg) | undefined;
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
          ...options.languages.map((code) =>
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
          ),
          options.onToggleAdd !== undefined &&
            (options.available?.length ?? 0) > 0
            ? h.button
                .class(buttonVariants({ variant: "ghost", size: "sm" }))
                .attr("type", "button")
                .attr("aria-label", "Add language")
                .on("click", options.onToggleAdd())
                .children(Icon(h, { icon: Plus, class: "size-4" }))
            : undefined,
          options.adding === true && options.onAdd !== undefined
            ? (options.available ?? []).map((language) =>
                h.button
                  .key(language)
                  .class(
                    "border-border rounded-md border px-2 py-1 text-xs font-semibold"
                  )
                  .attr("type", "button")
                  .on("click", () => options.onAdd?.(language))
                  .children(languageLabels[language])
              )
            : undefined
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

const clearError = (error: string | null, cleared: string): string | null =>
  error === cleared ? null : error;

const fixedCategoryOf = (
  category: string | undefined,
  fallback: string
): string => {
  const resolved = category?.trim().toLowerCase();
  return resolved === undefined || resolved.length === 0 ? fallback : resolved;
};

const sourceKeyOf = (props: QuestionFormProps): string | null => {
  if (props.draft !== undefined) {
    return `draft:${JSON.stringify(props.draft)}`;
  }
  return props.questionId === undefined ? null : `question:${props.questionId}`;
};

const sourceMatches = (
  props: QuestionFormProps,
  fields: QuestionFields
): boolean => {
  if (props.draft !== undefined) {
    return fields.editingId === (props.draft.id ?? null);
  }
  if (props.questionId === undefined) {
    return true;
  }
  return fields.editingId === props.questionId;
};

const CategoryControl = Html.ref("QuestionFormCategory", "select");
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
  editingBuiltIn: Schema.Boolean,
  categoria: Schema.String,
  primaryLang: Schema.Literals(LANGUAGES),
  language: Schema.Literals(LANGUAGES),
  uiLanguage: Schema.Literals(LANGUAGES),
  visibleLanguages: Schema.Array(Schema.Literals(LANGUAGES)),
  addingLanguage: Schema.Boolean,
  question: ContentFields,
  answers: Schema.Array(ContentFields),
  correct: Schema.Array(Schema.String),
  error: Schema.NullOr(Schema.String),
  status: Schema.Literals(["idle", "saving", "saved"]),
  uploadingSlot: Schema.NullOr(Schema.String),
  imageErrorSlot: Schema.NullOr(Schema.String),
  imageErrorReason: Schema.Literals(["file", "size"]),
  sourceLoaded: Schema.Boolean,
  sourceFailed: Schema.Boolean,
  sourceKey: Schema.NullOr(Schema.String),
});

type QuestionFormModel = typeof QuestionFormModel.Type;

const fieldsHaveLanguage = (
  fields: QuestionFields,
  language: Language
): boolean =>
  hasText(fields.question.text[language]) ||
  fields.answers.some((answer) => hasText(answer.text[language]));

const orderedLanguages = (
  visible: readonly Language[],
  current: Language
): readonly Language[] => [
  ...(visible.includes(current) ? [current] : []),
  ...LANGUAGES.filter(
    (language) => language !== current && visible.includes(language)
  ),
];

const uniqueLanguages = (languages: readonly Language[]): Language[] =>
  LANGUAGES.filter((language) => languages.includes(language));

const computeEnabledLanguages = (
  categories: readonly StoredCategory[],
  questions: readonly StoredCustomQuestion[],
  categoria: string
): readonly Language[] => {
  const category = categories.find((entry) => entry.id === categoria);
  const questionLanguages = LANGUAGES.filter((language) =>
    questions.some(
      (question) =>
        question.categoria === categoria &&
        question.content[language] !== undefined
    )
  );
  if (category === undefined) {
    return questionLanguages;
  }
  if (category.builtIn) {
    return uniqueLanguages([
      ...corpusLanguagesOf(categoria),
      ...questionLanguages,
    ]);
  }
  return uniqueLanguages([
    ...LANGUAGES.filter(
      (language) => (category.labels[language] ?? "").trim().length > 0
    ),
    ...questionLanguages,
  ]);
};

interface EnabledLanguagesEntry {
  readonly categories: readonly StoredCategory[];
  readonly languages: readonly Language[];
}

const enabledLanguagesCache = new WeakMap<
  readonly StoredCustomQuestion[],
  Map<string, EnabledLanguagesEntry>
>();

const enabledLanguagesOf = (
  categories: readonly StoredCategory[],
  questions: readonly StoredCustomQuestion[],
  categoria: string
): readonly Language[] => {
  let byCategory = enabledLanguagesCache.get(questions);
  if (byCategory === undefined) {
    byCategory = new Map();
    enabledLanguagesCache.set(questions, byCategory);
  }
  const cached = byCategory.get(categoria);
  if (cached !== undefined && cached.categories === categories) {
    return cached.languages;
  }
  const languages = computeEnabledLanguages(categories, questions, categoria);
  byCategory.set(categoria, { categories, languages });
  return languages;
};

const resetFields = () =>
  ({
    editingId: null,
    editingBuiltIn: false,
    categoria: FIRST_CATEGORY,
    question: emptyContent(),
    answers: emptyAnswers(),
    correct: [] as string[],
    error: null,
    uploadingSlot: null,
    imageErrorSlot: null,
    imageErrorReason: "file" as const,
    addingLanguage: false,
    visibleLanguages: [currentLanguage()] as Language[],
  }) satisfies UiStruct.EvolveFields<QuestionFormModel>;

const QuestionFormBase = Html.component({
  name: "QuestionForm",
  props: QuestionFormProps,
  model: QuestionFormModel,
  message: QuestionFormMessage,
  events: QuestionFormEvents,
  queries: {
    categories: {
      query: Categories,
      args: () => ({}),
    },
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
    },
  },
}).make({
  init: ($) => {
    const language = currentLanguage();
    const selectedCategory = $.props.category?.trim().toLowerCase();
    return {
      ...resetFields(),
      editingId: $.props.questionId ?? $.props.draft?.id ?? null,
      categoria:
        selectedCategory === undefined || selectedCategory.length === 0
          ? FIRST_CATEGORY
          : selectedCategory,
      primaryLang: language,
      language,
      uiLanguage: language,
      status: "idle",
      sourceLoaded: false,
      sourceFailed: false,
      sourceKey: null,
    };
  },
  update: ($, message) =>
    QuestionFormMessage.match(message, {
      ChangedUiLanguage: ({ language }) => {
        const untouched =
          $.model.editingId === null &&
          !hasTypedFields($.model.question) &&
          $.model.answers.every((answer) => !hasTypedFields(answer));
        return $.evolve({
          uiLanguage: language,
          primaryLang: untouched ? language : $.model.primaryLang,
          visibleLanguages: $.model.visibleLanguages.includes(language)
            ? $.model.visibleLanguages
            : [...$.model.visibleLanguages, language],
        });
      },
      PickedContentLanguage: ({ language }) =>
        $.evolve({
          language,
          visibleLanguages: $.model.visibleLanguages.includes(language)
            ? $.model.visibleLanguages
            : [...$.model.visibleLanguages, language],
        }),
      ToggledAddLanguage: () =>
        $.evolve({ addingLanguage: !$.model.addingLanguage }),
      AddedLanguage: ({ language }) =>
        $.evolve({
          addingLanguage: false,
          language,
          visibleLanguages: $.model.visibleLanguages.includes(language)
            ? $.model.visibleLanguages
            : [...$.model.visibleLanguages, language],
        }),
      PickedCategory: ({ categoria }) =>
        $.evolve({
          categoria,
          error: (error) => clearError(error, "custom.errors.category"),
        }),
      ChangedCategory: ({ categoria }) =>
        $.model.editingId === null
          ? $.evolve({
              categoria:
                categoria === null || categoria.trim().length === 0
                  ? FIRST_CATEGORY
                  : categoria.trim().toLowerCase(),
            })
          : $.model,
      UpdatedQuestionText: ({ value }) => {
        const { language, question } = $.model;
        rememberTypedText(question, language, value);
        const error = clearError(
          clearError($.model.error, "custom.errors.question"),
          "custom.errors.translation"
        );
        return error === $.model.error ? $.model : $.evolve({ error });
      },
      UpdatedAnswerText: ({ index, value }) => {
        const answer = $.model.answers[index];
        if (answer !== undefined) {
          rememberTypedText(answer, $.model.language, value);
        }
        const error = clearError(
          clearError($.model.error, "custom.errors.answers"),
          "custom.errors.translation"
        );
        return error === $.model.error ? $.model : $.evolve({ error });
      },
      PressedAddAnswer: () =>
        $.model.answers.length >= MAX_ANSWERS
          ? $.model
          : $.evolve({
              answers: [...$.model.answers, emptyContent()],
              error: (error) => clearError(error, "custom.errors.answers"),
            }),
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
          error: (error) => clearError(error, "custom.errors.correct"),
        }),
      ChoseImage: ({ slot, files }) => {
        const [file] = files;
        if (file === undefined) {
          return $.model;
        }
        if (!file.type.startsWith("image/")) {
          return $.evolve({ imageErrorSlot: slot, imageErrorReason: "file" });
        }
        if (file.size > MAX_IMAGE_BYTES) {
          return $.evolve({ imageErrorSlot: slot, imageErrorReason: "size" });
        }
        return $.evolve({ uploadingSlot: slot, imageErrorSlot: null }).run(
          UploadQuestionImage.make({ slot, file })
        );
      },
      RemovedImage: ({ slot }) =>
        slot === "question"
          ? $.evolve({
              imageErrorSlot: null,
              question: (question) =>
                carryTypedText(question, { ...question, imageId: null }),
            })
          : $.evolve({
              imageErrorSlot: null,
              answers: (answers) =>
                answers.map((answer, index) =>
                  keyAt(index) === slot
                    ? carryTypedText(answer, { ...answer, imageId: null })
                    : answer
                ),
            }),
      SucceededUploadImage: ({ slot, imageId }) => {
        if (slot === "question") {
          return $.evolve({
            uploadingSlot: null,
            imageErrorSlot: null,
            question: (question) =>
              carryTypedText(question, { ...question, imageId }),
          });
        }
        return $.evolve({
          uploadingSlot: null,
          imageErrorSlot: null,
          answers: (answers) =>
            answers.map((answer, index) =>
              keyAt(index) === slot
                ? carryTypedText(answer, { ...answer, imageId })
                : answer
            ),
        });
      },
      FailedUploadImage: ({ slot }) =>
        $.evolve({
          uploadingSlot: null,
          imageErrorSlot: slot,
          imageErrorReason: "file",
        }),
      LoadedSource: ({ fields }) => {
        if (!sourceMatches($.props, fields)) {
          return $.model;
        }
        return $.evolve({
          editingId: fields.editingId,
          editingBuiltIn: fields.builtIn,
          categoria: fields.categoria,
          primaryLang: fields.primaryLang,
          language: fields.primaryLang,
          visibleLanguages: uniqueLanguages([
            $.model.uiLanguage,
            fields.primaryLang,
            ...LANGUAGES.filter((language) =>
              fieldsHaveLanguage(fields, language)
            ),
          ]),
          question: fields.question,
          answers: fields.answers,
          correct: fields.correct,
          error: null,
          status: "idle",
          sourceLoaded: true,
          sourceFailed: false,
          sourceKey: sourceKeyOf($.props),
        });
      },
      FailedLoadSource: ({ reason }) =>
        $.evolve({
          status: "idle",
          error: reason,
          sourceLoaded: true,
          sourceFailed: true,
          sourceKey: sourceKeyOf($.props),
        }),
      SubmittedForm: () => {
        const sourceKey = sourceKeyOf($.props);
        if (
          $.model.status === "saving" ||
          $.model.sourceFailed ||
          (sourceKey !== null && $.model.sourceKey !== sourceKey)
        ) {
          return $.model;
        }
        const args = {
          editingId: $.model.editingId,
          edited: $.model.editingBuiltIn,
          categoria: $.model.categoria,
          primaryLang: $.model.primaryLang,
          question: withTypedText($.model.question),
          answers: $.model.answers.map(withTypedText),
          correct: $.model.correct,
        };
        return $.evolve({ status: "saving", error: null }).run(
          SaveQuestion.make(args)
        );
      },
      SucceededSaveQuestion: ({ id, label }) =>
        $.evolve({
          ...resetFields(),
          categoria: fixedCategoryOf($.props.category, $.model.categoria),
          primaryLang: $.model.uiLanguage,
          status: "saved",
        }).emit(QuestionFormEvents.Saved({ id, label })),
      FailedSaveQuestion: ({ reason }) => {
        const failed = $.evolve({ status: "idle", error: reason });
        const field = invalidFieldOf(reason);
        return field === null ? failed : failed.run(focusCommand(field));
      },
      PressedCancelEdit: () =>
        $.evolve({
          ...resetFields(),
          categoria: fixedCategoryOf($.props.category, $.model.categoria),
          primaryLang: $.model.uiLanguage,
          status: "idle",
        }).emit(QuestionFormEvents.Cancelled()),
    }),
  subscriptions: ({ props }) => {
    const sourceKey = sourceKeyOf(props);
    return [
      sourceKey !== null &&
        Subscription.make("source", sourceKey, () =>
          Stream.fromEffect(loadMessage(props))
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
      Subscription.make("category", props.category ?? null, (categoria) =>
        Stream.make(QuestionFormMessage.ChangedCategory({ categoria }))
      ),
    ];
  },
  view: (h, model) => {
    const t = (key: string): string => translate(model.uiLanguage, key);
    const categories = categoriesOf(h.queries.categories);
    const categoryItems =
      categories.length > 0
        ? categories.map((category) => ({
            value: category.id,
            label: labelFor(category, model.uiLanguage),
          }))
        : CATEGORY_IDS.map((id) => ({
            value: id,
            label: categoryLabel(id),
          }));
    const editing = model.editingId !== null;
    const visibleLanguages = uniqueLanguages([
      ...model.visibleLanguages,
      ...enabledLanguagesOf(
        categories,
        customQuestionsOf(h.queries.customQuestions),
        model.categoria
      ),
    ]);
    const contentLanguages = orderedLanguages(
      visibleLanguages,
      model.uiLanguage
    );
    const availableLanguages = LANGUAGES.filter(
      (language) => !visibleLanguages.includes(language)
    );
    const invalidField = invalidFieldOf(model.error);
    const errorText = (field: InvalidField): string =>
      invalidField === field && model.error !== null ? t(model.error) : "";
    const imageErrorLabel = (slot: string): string =>
      t(
        model.imageErrorSlot === slot && model.imageErrorReason === "size"
          ? "custom.errors.imageTooLarge"
          : "custom.errors.image"
      );

    const sourceKey = sourceKeyOf(h.props);
    const awaitingSource = sourceKey !== null && sourceKey !== model.sourceKey;
    if (awaitingSource) {
      return h.div
        .attr("role", "status")
        .class("text-muted-foreground py-4 text-sm")
        .children(t("custom.loadingQuestion"));
    }
    if (model.sourceFailed) {
      return h.div
        .attr("role", "alert")
        .class("text-destructive py-4 text-sm")
        .children(t("custom.loadQuestionFailed"));
    }

    const fixedCategory = h.props.category !== undefined;

    return h.section
      .class("flex flex-col gap-4")
      .attr("data-slot", "question-form")
      .children(
        Form(h, {
          onEmit: () => QuestionFormMessage.SubmittedForm(),
          view: (form) =>
            form.root(h.form.class("space-y-5")).children(
              fixedCategory
                ? undefined
                : Field(h, {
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
                          element: field.control(h.select.ref(CategoryControl)),
                          value: model.categoria,
                          items: categoryItems,
                          onSelect: (categoria) =>
                            QuestionFormMessage.PickedCategory({ categoria }),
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
                      languages: contentLanguages,
                      available: availableLanguages,
                      adding: model.addingLanguage,
                      onToggleAdd: () =>
                        QuestionFormMessage.ToggledAddLanguage(),
                      onAdd: (language) =>
                        QuestionFormMessage.AddedLanguage({ language }),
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
                        .value(typedTextOf(model.question, model.language))
                        .on("input", ({ value }) =>
                          QuestionFormMessage.UpdatedQuestionText({ value })
                        )
                    ),
                    ImageField(h, {
                      slot: "question",
                      imageId: model.question.imageId,
                      label: t("custom.addImage"),
                      errorLabel: imageErrorLabel("question"),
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
                      languages: contentLanguages,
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
                            cn(
                              "space-y-2 rounded-lg border p-3",
                              correct
                                ? "border-green-500/60 bg-green-500/5 dark:border-green-400/60 dark:bg-green-400/10"
                                : "border-border dark:bg-muted/30"
                            )
                          )
                          .attrs({ role: "group", "aria-label": placeholder })
                          .children(
                            h.div.class("flex items-center gap-2").children(
                              h.label
                                .class("flex min-w-0 flex-1 items-center gap-2")
                                .children(
                                  h.span.class("sr-only").children(placeholder),
                                  Input(h, {
                                    element: field.member(
                                      h.input.ref(AnswerControl.at(index))
                                    ),
                                    value: typedTextOf(answer, model.language),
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
                                class: correct
                                  ? "border-green-500 bg-green-500 text-green-950 hover:bg-green-500/90 dark:border-green-400 dark:bg-green-400 dark:text-green-950 dark:hover:bg-green-400/90"
                                  : undefined,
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
                              errorLabel: imageErrorLabel(key),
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
              h.div
                .class(
                  "flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3"
                )
                .attr("data-slot", "question-actions")
                .children(
                  editing
                    ? Button(h, {
                        variant: "ghost",
                        size: "sm",
                        class: "text-muted-foreground self-start",
                        onPress: QuestionFormMessage.PressedCancelEdit(),
                      }).children(Icon(h, { icon: X }), t("custom.cancelEdit"))
                    : undefined,
                  Button(h, {
                    size: "lg",
                    class:
                      "bg-foreground text-background hover:bg-foreground/85 w-full sm:w-auto sm:min-w-40",
                    props: {
                      type: "submit",
                      disabled: model.status === "saving",
                    },
                  }).children(
                    Icon(h, { icon: editing ? Check : Plus }),
                    editing ? t("custom.update") : t("custom.save")
                  ),
                  model.status === "saved"
                    ? h.span
                        .class("text-xs text-green-600")
                        .children(t("custom.saved"))
                    : undefined
                )
            ),
        })
      );
  },
});

export const QuestionForm = Component.provide(QuestionFormBase, [
  SaveQuestion.layer,
  UploadQuestionImage.layer,
]);
