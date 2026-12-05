import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlFiles } from "@effect/ui/html";
import { Download, FolderUp } from "@lucide/icons";
import { cn } from "cn";
import { Effect, Exit, Result, Schema, Stream } from "effect";

import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import {
  CustomQuestions,
  customQuestionsOf,
} from "@/app/queries/CustomQuestions.ts";
import { QuestionEdits, questionEditsOf } from "@/app/queries/QuestionEdits.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { Button, buttonVariants } from "@/app/ui/button.ts";
import { Icon } from "@/app/ui/icon.ts";
import {
  QuestionSetIssueSchema,
  questionSetIssue,
} from "@/lib/db/question-set-issues.ts";
import type { QuestionSetIssue } from "@/lib/db/question-set-issues.ts";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";
import { parseQuestionSetZipResultAsync } from "@/lib/db/zip";

const EXPORT_FILENAME = "question-set.zip";

export const ZipPanelMessage = UiSchema.TaggedEnum({
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ClickedExport: {},
  ClickedExportCustom: {},
  ChoseQuestionSet: { files: Schema.Array(Schema.instanceOf(File)) },
  ExportedQuestionSet: {},
  FailedExportQuestionSet: {
    issues: Schema.Array(QuestionSetIssueSchema),
  },
  SucceededImportQuestionSet: {
    count: Schema.Number,
    restored: Schema.Number,
    edits: Schema.Number,
    categories: Schema.Number,
  },
  FailedImportQuestionSet: {
    issues: Schema.Array(QuestionSetIssueSchema),
  },
});

const ZipPanelModel = Schema.Struct({
  language: Schema.Literals(LANGUAGES),
  status: Schema.Literals([
    "Idle",
    "Busy",
    "Imported",
    "Failed",
    "FailedExport",
  ]),
  importedCount: Schema.Number,
  restoredCount: Schema.Number,
  importedEdits: Schema.Number,
  createdCategories: Schema.Number,
  issues: Schema.Array(QuestionSetIssueSchema),
});

const TransferArgs = Schema.Struct({
  kind: Schema.Literals(["Export", "Import"]),
  scope: Schema.optional(Schema.Literals(["all", "custom"])),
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
      const exportArchive = (scope: "all" | "custom") =>
        Effect.gen(function* exportArchiveEffect() {
          const exported = yield* Effect.exit(
            userData.exportSet({ scope }).pipe(
              Effect.flatMap((blob) =>
                Effect.promise(async () => await blob.arrayBuffer())
              ),
              Effect.flatMap((bytes) =>
                HtmlFiles.download(
                  new File([bytes], EXPORT_FILENAME, {
                    type: "application/zip",
                  })
                )
              ),
              Effect.as(ZipPanelMessage.ExportedQuestionSet())
            )
          );
          return Exit.isFailure(exported)
            ? ZipPanelMessage.FailedExportQuestionSet({
                issues: [
                  questionSetIssue(
                    "EXPORT_FAILED",
                    "$",
                    "The set could not be exported."
                  ),
                ],
              })
            : exported.value;
        });
      const importArchive = (file: File, language: Language) =>
        Effect.gen(function* importArchiveEffect() {
          const bytes = yield* Effect.exit(HtmlFiles.readAsBytes(file));
          if (Exit.isFailure(bytes)) {
            return ZipPanelMessage.FailedImportQuestionSet({
              issues: [
                questionSetIssue(
                  "ARCHIVE_INVALID",
                  "$",
                  "The file could not be read."
                ),
              ],
            });
          }
          const parsed = yield* Effect.promise(
            async () => await parseQuestionSetZipResultAsync(bytes.value)
          );
          if (Result.isFailure(parsed)) {
            return ZipPanelMessage.FailedImportQuestionSet({
              issues: parsed.failure,
            });
          }
          const imported = yield* Effect.exit(
            userData.importSet({ set: parsed.success, language })
          );
          if (Exit.isFailure(imported)) {
            return ZipPanelMessage.FailedImportQuestionSet({
              issues: [
                questionSetIssue(
                  "IMPORT_FAILED",
                  "$",
                  "The set could not be saved."
                ),
              ],
            });
          }
          const result = imported.value;
          return ZipPanelMessage.SucceededImportQuestionSet({
            count: typeof result === "number" ? result : result.imported,
            restored: typeof result === "number" ? 0 : result.restored,
            edits: typeof result === "number" ? 0 : result.edits,
            categories: typeof result === "number" ? 0 : result.categories,
          });
        });
      return ({ kind, scope, file, language }) => {
        if (kind === "Export") {
          return exportArchive(scope ?? "all");
        }
        return file === undefined
          ? Effect.succeed(
              ZipPanelMessage.FailedImportQuestionSet({ issues: [] })
            )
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
    categories: {
      query: Categories,
      args: () => ({}),
    },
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
    importedEdits: 0,
    createdCategories: 0,
    issues: [],
  }),
  update: ($, message) =>
    ZipPanelMessage.match(message, {
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ClickedExport: () =>
        categoriesOf($.queries.categories).every(
          (category) => !category.builtIn
        ) &&
        customQuestionsOf($.queries.customQuestions).length === 0 &&
        questionEditsOf($.queries.questionEdits).length === 0
          ? $.model
          : $.evolve({ status: "Busy", issues: [] }).run(
              TransferQuestionSet.make({ kind: "Export", scope: "all" })
            ),
      ClickedExportCustom: () =>
        customQuestionsOf($.queries.customQuestions).length === 0
          ? $.model
          : $.evolve({ status: "Busy", issues: [] }).run(
              TransferQuestionSet.make({ kind: "Export", scope: "custom" })
            ),
      ChoseQuestionSet: ({ files: [file] }) =>
        file === undefined
          ? $.model
          : $.evolve({
              status: "Busy",
              importedCount: 0,
              restoredCount: 0,
              importedEdits: 0,
              createdCategories: 0,
              issues: [],
            }).run(
              TransferQuestionSet.make({
                kind: "Import",
                file,
                language: $.model.language,
              })
            ),
      SucceededImportQuestionSet: ({ count, restored, edits, categories }) =>
        $.evolve({
          status: "Imported",
          importedCount: count,
          restoredCount: restored,
          importedEdits: edits,
          createdCategories: categories,
          issues: [],
        }),
      ExportedQuestionSet: () => $.evolve({ status: "Idle" }),
      FailedExportQuestionSet: ({ issues }) =>
        $.evolve({
          status: "FailedExport",
          importedCount: 0,
          restoredCount: 0,
          importedEdits: 0,
          createdCategories: 0,
          issues,
        }),
      FailedImportQuestionSet: ({ issues }) =>
        $.evolve({
          status: "Failed",
          importedCount: 0,
          restoredCount: 0,
          importedEdits: 0,
          createdCategories: 0,
          issues,
        }),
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
    const customCount = customQuestionsOf(h.queries.customQuestions).length;
    const exportableCount =
      categoriesOf(h.queries.categories).filter((category) => category.builtIn)
        .length +
      customCount +
      questionEditsOf(h.queries.questionEdits).length;
    const busy = model.status === "Busy";
    const issueText = (issue: QuestionSetIssue): string =>
      translate(model.language, `custom.issues.${issue.code}`, {
        ...issue.params,
        detail: issue.message,
        defaultValue: issue.message,
      });
    return h.div
      .class("flex w-full flex-col gap-3")
      .attr("aria-busy", busy ? "true" : undefined)
      .children(
        h.div.class("flex w-full flex-col gap-2").children(
          h.label
            .class(
              cn(
                buttonVariants({ variant: "outline" }),
                "h-12 w-full cursor-pointer px-4 text-base",
                busy && "pointer-events-none opacity-50"
              )
            )
            .children(
              Icon(h, { icon: FolderUp }),
              h.span
                .class("truncate")
                .children(translate(model.language, "custom.import")),
              h.input
                .attrs({ type: "file", accept: ".zip,application/zip" })
                .attr("disabled", busy ? "" : undefined)
                .class("sr-only")
                .value("")
                .on("change", ({ files }) =>
                  ZipPanelMessage.ChoseQuestionSet({ files })
                )
            ),
          Button(h, {
            variant: "outline",
            class: "h-12 w-full px-4 text-base",
            props: { disabled: exportableCount === 0 || busy },
            onPress: ZipPanelMessage.ClickedExport(),
          }).children(
            Icon(h, { icon: Download }),
            h.span
              .class("truncate")
              .children(translate(model.language, "custom.export"))
          ),
          Button(h, {
            variant: "outline",
            class: "h-12 w-full px-4 text-base",
            props: { disabled: customCount === 0 || busy },
            onPress: ZipPanelMessage.ClickedExportCustom(),
          }).children(
            Icon(h, { icon: Download }),
            h.span
              .class("truncate")
              .children(translate(model.language, "custom.exportCustom"))
          )
        ),
        h.p
          .class("text-muted-foreground text-xs")
          .children(translate(model.language, "custom.exportHint")),
        model.status === "Imported"
          ? h
              .el("output")
              .attr("class", "text-sm text-green-600")
              .attr("aria-live", "polite")
              .children(
                translate(model.language, "custom.imported", {
                  count: model.importedCount,
                }),
                model.importedEdits > 0
                  ? h.span.class("block").children(
                      translate(model.language, "custom.importedEdits", {
                        count: model.importedEdits,
                      })
                    )
                  : null,
                model.createdCategories > 0
                  ? h.span.class("block").children(
                      translate(model.language, "custom.importedCategories", {
                        count: model.createdCategories,
                      })
                    )
                  : null,
                model.restoredCount > 0
                  ? h.span.class("block").children(
                      translate(model.language, "custom.importedRestored", {
                        count: model.restoredCount,
                      })
                    )
                  : null
              )
          : null,
        model.status === "Failed" || model.status === "FailedExport"
          ? h.div
              .class("flex flex-col gap-2")
              .attr("role", "alert")
              .children(
                h.p
                  .class("text-destructive text-xs")
                  .children(
                    translate(
                      model.language,
                      model.status === "Failed"
                        ? "custom.importError"
                        : "custom.exportError"
                    )
                  ),
                model.issues.length === 0
                  ? null
                  : h.ul
                      .class(
                        "border-destructive/30 text-destructive flex flex-col gap-1.5 rounded-lg border p-3 text-xs"
                      )
                      .children(
                        ...model.issues.map((issue) =>
                          h.li.children(
                            h.code
                              .class(
                                "text-muted-foreground block font-mono text-[0.7rem]"
                              )
                              .children(issue.path),
                            h.span.children(issueText(issue))
                          )
                        )
                      )
              )
          : null
      );
  },
});

export const ZipPanel = Component.provide(ZipPanelBase, [
  TransferQuestionSet.layer,
]);
