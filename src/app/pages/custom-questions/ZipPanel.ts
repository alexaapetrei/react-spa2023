import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlFiles } from "@effect/ui/html";
import { Download, FolderUp } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Exit, Schema, Stream } from "effect";

import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { QuestionEdits, questionEditsOf } from "@/app/queries/QuestionEdits.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { LANGUAGES } from "@/lib/db/types";
import type { CustomQuestionDraft, Language } from "@/lib/db/types";
import { parseQuestionSetZip } from "@/lib/db/zip";
import type { ParsedQuestionSet } from "@/lib/db/zip";

const EXPORT_FILENAME = "question-set.zip";
const ANSWER_KEY = /^[a-t]$/u;

export const ZipPanelMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ClickedExport: {},
  ChoseQuestionSet: { files: Schema.Array(Schema.instanceOf(File)) },
  ExportedQuestionSet: {},
  SucceededImportQuestionSet: {
    count: Schema.Number,
    restored: Schema.Number,
  },
  FailedImportQuestionSet: {},
});

const acceptedSet = (drafts: readonly CustomQuestionDraft[]): boolean =>
  drafts.every((draft) =>
    Object.keys(draft.ans).every((key) => ANSWER_KEY.test(key))
  );

const parsedFromArchive = (bytes: Uint8Array): ParsedQuestionSet => {
  const parsed = parseQuestionSetZip(bytes);
  if (!acceptedSet(parsed.drafts)) {
    throw new Error("The question set uses unsupported categories or answers.");
  }
  return parsed;
};

const ZipPanelModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  status: Schema.Literals(["Idle", "Imported", "Failed"]),
  importedCount: Schema.Number,
  restoredCount: Schema.Number,
});

const TransferArgs = Schema.Struct({
  kind: Schema.Literals(["Export", "Import"]),
  file: Schema.optional(Schema.instanceOf(File)),
  language: Schema.optional(Schema.Literals(LANGUAGES)),
});

export class TransferQuestionSet extends Command.Service<TransferQuestionSet>()(
  "custom-questions/TransferQuestionSet",
  { args: TransferArgs, success: ZipPanelMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* buildTransfer() {
      const userData = yield* UserData;
      const exportArchive = () =>
        userData.exportSet().pipe(
          Effect.flatMap((blob) => Effect.promise(() => blob.arrayBuffer())),
          Effect.flatMap((bytes) =>
            HtmlFiles.download(
              new File([bytes], EXPORT_FILENAME, { type: "application/zip" })
            )
          ),
          Effect.as(ZipPanelMessage.ExportedQuestionSet())
        );
      const importArchive = (file: File, language: Language) =>
        Effect.exit(
          HtmlFiles.readAsBytes(file).pipe(
            Effect.flatMap((bytes) =>
              Effect.try(() => parsedFromArchive(bytes))
            ),
            Effect.flatMap((set) => userData.importSet({ set, language }))
          )
        ).pipe(
          Effect.map((exit) => {
            if (Exit.isFailure(exit)) {
              return ZipPanelMessage.FailedImportQuestionSet();
            }
            const result = exit.value;
            return ZipPanelMessage.SucceededImportQuestionSet({
              count: typeof result === "number" ? result : result.imported,
              restored: typeof result === "number" ? 0 : result.restored,
            });
          })
        );
      return ({ kind, file, language }) => {
        if (kind === "Export") {
          return exportArchive();
        }
        return file === undefined
          ? Effect.succeed(ZipPanelMessage.FailedImportQuestionSet())
          : importArchive(file, language ?? currentLanguage());
      };
    })
  );
}

const ZipPanelBase = Html.component({
  name: "ZipPanel",
  model: ZipPanelModel,
  message: ZipPanelMessage,
  queries: {
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
    },
    questionEdits: {
      query: QuestionEdits,
      args: () => ({}),
    },
  },
}).make({
  init: () => ({
    language: currentLanguage(),
    status: "Idle",
    importedCount: 0,
    restoredCount: 0,
  }),
  update: ($, message) =>
    ZipPanelMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ClickedExport: () =>
        customQuestionsOf($.queries.customQuestions).length === 0 &&
        questionEditsOf($.queries.questionEdits).length === 0
          ? $.model
          : $.run(TransferQuestionSet.make({ kind: "Export" })),
      ChoseQuestionSet: ({ files: [file] }) =>
        file === undefined
          ? $.model
          : $.evolve({
              status: "Idle",
              importedCount: 0,
              restoredCount: 0,
            }).run(
              TransferQuestionSet.make({
                kind: "Import",
                file,
                language: $.model.language,
              })
            ),
      SucceededImportQuestionSet: ({ count, restored }) =>
        $.evolve({
          status: "Imported",
          importedCount: count,
          restoredCount: restored,
        }),
      ExportedQuestionSet: () => $.model,
      FailedImportQuestionSet: () =>
        $.evolve({ status: "Failed", importedCount: 0, restoredCount: 0 }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) => ZipPanelMessage.ChangedLanguage({ language }))
      )
    ),
  ],
  view: (h, model) => {
    const exportableCount =
      customQuestionsOf(h.queries.customQuestions).length +
      questionEditsOf(h.queries.questionEdits).length;
    return h.div.class("flex w-full flex-col gap-3").children(
      h.div.class("flex w-full flex-col gap-2").children(
        h.label
          .class(
            cn(
              buttonVariants({ variant: "outline" }),
              "h-12 w-full cursor-pointer px-4 text-base"
            )
          )
          .children(
            Icon(h, { icon: FolderUp }),
            h.span
              .class("truncate")
              .children(translate(model.language, "custom.import")),
            h.input
              .attrs({ type: "file", accept: ".zip,application/zip" })
              .class("sr-only")
              .value("")
              .on("change", ({ files }) =>
                ZipPanelMessage.ChoseQuestionSet({ files })
              )
          ),
        Button(h, {
          variant: "outline",
          class: "h-12 w-full px-4 text-base",
          props: { disabled: exportableCount === 0 },
          onPress: ZipPanelMessage.ClickedExport(),
        }).children(
          Icon(h, { icon: Download }),
          h.span
            .class("truncate")
            .children(translate(model.language, "custom.export"))
        )
      ),
      h.p
        .class("text-muted-foreground text-xs")
        .children(translate(model.language, "custom.exportHint")),
      model.status === "Imported"
        ? h
            .el("output")
            .attr("class", "text-sm text-green-600")
            .children(
              translate(model.language, "custom.imported", {
                count: model.importedCount,
              }),
              model.restoredCount > 0
                ? h.span.class("block").children(
                    translate(model.language, "custom.importedRestored", {
                      count: model.restoredCount,
                    })
                  )
                : null
            )
        : null,
      model.status === "Failed"
        ? h.p
            .class("text-destructive text-xs")
            .attr("role", "alert")
            .children(translate(model.language, "custom.importError"))
        : null
    );
  },
});

export const ZipPanel = Component.provide(ZipPanelBase, [
  TransferQuestionSet.layer,
]);
