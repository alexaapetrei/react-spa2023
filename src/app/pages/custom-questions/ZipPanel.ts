import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlFiles } from "@effect/ui/html";
import { Download, FolderUp } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Exit, Schema, Stream } from "effect";

import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import { CATEGORY_IDS } from "@/lib/categories";
import { LANGUAGES } from "@/lib/db/types";
import type { CustomQuestionDraft } from "@/lib/db/types";
import { parseQuestionSetZip } from "@/lib/db/zip";

const EXPORT_FILENAME = "question-set.zip";
const ANSWER_KEY = /^[a-t]$/u;

export const ZipPanelMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedQuestionCount: { count: Schema.Number },
  ClickedExport: {},
  ChoseQuestionSet: { files: Schema.Array(Schema.instanceOf(File)) },
  ExportedQuestionSet: {},
  SucceededImportQuestionSet: { count: Schema.Number },
  FailedImportQuestionSet: {},
});

const acceptedSet = (drafts: readonly CustomQuestionDraft[]): boolean =>
  drafts.every(
    (draft) =>
      CATEGORY_IDS.includes(draft.categoria) &&
      Object.keys(draft.ans).every((key) => ANSWER_KEY.test(key))
  );

const draftsFromArchive = (
  bytes: Uint8Array
): readonly CustomQuestionDraft[] => {
  const { drafts } = parseQuestionSetZip(bytes);
  if (!acceptedSet(drafts)) {
    throw new Error("The question set uses unsupported categories or answers.");
  }
  return drafts;
};

const ZipPanelModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  exportableCount: Schema.Number,
  status: Schema.Literals(["Idle", "Imported", "Failed"]),
  importedCount: Schema.Number,
});

const TransferArgs = Schema.Struct({
  kind: Schema.Literals(["Export", "Import"]),
  file: Schema.optional(Schema.instanceOf(File)),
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
      const importArchive = (file: File) =>
        Effect.exit(
          HtmlFiles.readAsBytes(file).pipe(
            Effect.flatMap((bytes) =>
              Effect.try(() => draftsFromArchive(bytes))
            ),
            Effect.flatMap((drafts) => userData.importSet(drafts))
          )
        ).pipe(
          Effect.map((exit) =>
            Exit.isSuccess(exit)
              ? ZipPanelMessage.SucceededImportQuestionSet({
                  count: exit.value,
                })
              : ZipPanelMessage.FailedImportQuestionSet()
          )
        );
      return ({ kind, file }) => {
        if (kind === "Export") {
          return exportArchive();
        }
        return file === undefined
          ? Effect.succeed(ZipPanelMessage.FailedImportQuestionSet())
          : importArchive(file);
      };
    })
  );
}

const ZipPanelBase = Html.component({
  name: "ZipPanel",
  model: ZipPanelModel,
  message: ZipPanelMessage,
}).make({
  init: () => ({
    language: currentLanguage(),
    exportableCount: 0,
    status: "Idle",
    importedCount: 0,
  }),
  update: ($, message) =>
    ZipPanelMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedQuestionCount: ({ count }) => $.evolve({ exportableCount: count }),
      ClickedExport: () =>
        $.model.exportableCount === 0
          ? $.model
          : $.run(TransferQuestionSet.make({ kind: "Export" })),
      ChoseQuestionSet: ({ files: [file] }) =>
        file === undefined
          ? $.model
          : $.evolve({ status: "Idle", importedCount: 0 }).run(
              TransferQuestionSet.make({ kind: "Import", file })
            ),
      SucceededImportQuestionSet: ({ count }) =>
        $.evolve({ status: "Imported", importedCount: count }),
      ExportedQuestionSet: () => $.model,
      FailedImportQuestionSet: () =>
        $.evolve({ status: "Failed", importedCount: 0 }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) => ZipPanelMessage.ChangedLanguage({ language }))
      )
    ),
    Subscription.make(
      "customQuestions",
      Stream.fromEffect(UserData).pipe(
        Stream.flatMap((userData) => userData.customQuestions),
        Stream.map((questions) =>
          ZipPanelMessage.ChangedQuestionCount({ count: questions.length })
        )
      )
    ),
  ],
  view: (h, model) =>
    h.div.class("flex w-full flex-col gap-2 sm:w-auto").children(
      h.div.class("flex w-full items-center gap-2").children(
        h.label
          .class(
            cn(
              buttonVariants({ variant: "outline" }),
              "min-w-0 flex-1 cursor-pointer sm:flex-none"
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
          class: "min-w-0 flex-1 sm:flex-none",
          props: { disabled: model.exportableCount === 0 },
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
              })
            )
        : null,
      model.status === "Failed"
        ? h.p
            .class("text-destructive text-xs")
            .attr("role", "alert")
            .children(translate(model.language, "custom.importError"))
        : null
    ),
});

export const ZipPanel = Component.provide(ZipPanelBase, [
  TransferQuestionSet.layer,
]);
