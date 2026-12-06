import { UiSchema } from "@effect/ui";
import { Dialog } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import { CategoryPanel } from "@/app/pages/custom-questions/CategoryPanel.ts";
import { currentLanguage, translate } from "@/app/services/i18n.ts";

const NewCategoryDialogMessage = UiSchema.TaggedEnum({
  ViewChanged: { view: Schema.Literals(["list", "edit"]) },
  Closed: {},
});

const NewCategoryDialogEvents = UiSchema.TaggedEnum({
  Closed: {},
});

const noop = (): undefined => undefined;

const backdropClass =
  "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 fixed inset-0 z-50 bg-black/50";
const viewportClass = "fixed inset-0 z-50 flex items-center justify-center p-4";
const popupClass =
  "bg-background relative w-full max-w-md rounded-xl border p-4 shadow-lg";

export const NewCategoryDialog = Html.component({
  name: "NewCategoryDialog",
  props: Schema.Struct({ open: Schema.Boolean }),
  model: Schema.Struct({ editorSeen: Schema.Boolean }),
  message: NewCategoryDialogMessage,
  events: NewCategoryDialogEvents,
}).make({
  init: () => ({ editorSeen: false }),
  update: ($, message) =>
    NewCategoryDialogMessage.match(message, {
      ViewChanged: ({ view }) => {
        if (view === "edit") {
          return $.evolve({ editorSeen: true });
        }
        return $.model.editorSeen
          ? $.evolve({ editorSeen: false }).emit(
              NewCategoryDialogEvents.Closed()
            )
          : $.model;
      },
      Closed: () =>
        $.evolve({ editorSeen: false }).emit(NewCategoryDialogEvents.Closed()),
    }),
  view: (h) => {
    const language = currentLanguage();

    return Dialog(h, {
      key: "new-category",
      props: { open: h.props.open },
      onEmit: {
        RequestedOpen: noop,
        RequestedClose: () => NewCategoryDialogMessage.Closed(),
        Settled: noop,
      },
      view: (dialog) => {
        const portal = dialog.portal(h.div);
        return h.div.class("contents").children(
          portal?.children(
            dialog.backdrop(h.div.class(backdropClass)),
            dialog.viewport(h.div.class(viewportClass)).children(
              dialog
                .popup(h.div.class(popupClass))
                .attr("data-slot", "new-category-dialog")
                .children(
                  dialog
                    .title(h.h2)
                    .class("sr-only")
                    .children(translate(language, "categories.new")),
                  CategoryPanel(h, {
                    key: "panel",
                    props: {
                      variant: "rail",
                      heading: false,
                      commandKind: "new",
                      commandSeq: 0,
                    },
                    onEmit: {
                      Selected: noop,
                      RequestedClose: () => NewCategoryDialogMessage.Closed(),
                      RequestedReveal: noop,
                      ChangedView: ({ view }) =>
                        NewCategoryDialogMessage.ViewChanged({ view }),
                      CommandApplied: noop,
                    },
                  })
                )
            )
          )
        );
      },
    });
  },
});
