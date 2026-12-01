import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { Button } from "./button.ts";
import { Collapsible } from "./collapsible.ts";
import { Sheet } from "./dialog.ts";
import { DropdownMenu } from "./menu.ts";
import { ScrollArea } from "./scroll-area.ts";
import { Select } from "./select.ts";
import { Tooltip } from "./tooltip.ts";

const SheetMessage = UiSchema.TaggedEnum({
  RequestedOpenSettings: {},
  RequestedCloseSettings: {},
});

const Settings = Html.component({
  name: "Settings",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: SheetMessage,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenSettings: ($) => $.evolve({ open: true }),
    RequestedCloseSettings: ($) => $.evolve({ open: false }),
  },
  view: (h, model) =>
    Sheet(h, {
      props: { id: "settings", open: model.open },
      onRequestOpen: () => SheetMessage.RequestedOpenSettings(),
      onRequestClose: () => SheetMessage.RequestedCloseSettings(),
      title: "Settings",
      description: "Preferences",
      trigger: h.button.class("trigger").children("Open settings"),
      children: [h.p("Body")],
    }),
});

const SelectMessage = UiSchema.TaggedEnum({
  RequestedOpenCategory: {},
  RequestedCloseCategory: {},
  PickedCategory: { value: Schema.String },
});

const categories = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
] as const;

const CategoryPicker = Html.component({
  name: "CategoryPicker",
  model: Schema.Struct({ open: Schema.Boolean, value: Schema.String }),
  message: SelectMessage,
}).make({
  init: () => ({ open: false, value: "b" }),
  update: {
    RequestedOpenCategory: ($) => $.evolve({ open: true }),
    RequestedCloseCategory: ($) => $.evolve({ open: false }),
    PickedCategory: ($, { value }) => $.evolve({ open: false, value }),
  },
  view: (h, model) =>
    Select(h, {
      props: {
        open: model.open,
        value: model.value,
        items: categories,
        placeholder: "Pick a category",
      },
      label: "Category",
      onRequestOpen: () => SelectMessage.RequestedOpenCategory(),
      onRequestClose: () => SelectMessage.RequestedCloseCategory(),
      onPicked: (value) => SelectMessage.PickedCategory({ value }),
    }),
});

const MenuMessage = UiSchema.TaggedEnum({
  RequestedOpenLanguage: {},
  RequestedCloseLanguage: {},
  PickedLanguage: { value: Schema.String },
});

const LanguageMenu = Html.component({
  name: "LanguageMenu",
  model: Schema.Struct({ open: Schema.Boolean, language: Schema.String }),
  message: MenuMessage,
}).make({
  init: () => ({ open: false, language: "ro" }),
  update: {
    RequestedOpenLanguage: ($) => $.evolve({ open: true }),
    RequestedCloseLanguage: ($) => $.evolve({ open: false }),
    PickedLanguage: ($, { value }) =>
      $.evolve({ language: value, open: false }),
  },
  view: (h, model) =>
    DropdownMenu(h, {
      props: {
        open: model.open,
        items: [
          {
            value: "ro",
            label: "Română",
            kind: "radio",
            checked: model.language === "ro",
          },
          {
            value: "en",
            label: "English",
            kind: "radio",
            checked: model.language === "en",
          },
        ],
      },
      onRequestOpen: () => MenuMessage.RequestedOpenLanguage(),
      onRequestClose: () => MenuMessage.RequestedCloseLanguage(),
      onPicked: (value) => MenuMessage.PickedLanguage({ value }),
      trigger: h.button.attr("aria-label", "Language").children("Română"),
    }),
});

const DetailsMessage = UiSchema.TaggedEnum({
  ToggledDetails: { open: Schema.Boolean },
});

const Details = Html.component({
  name: "Details",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: DetailsMessage,
}).make({
  init: () => ({ open: false }),
  update: {
    ToggledDetails: ($, { open }) => $.evolve({ open }),
  },
  view: (h, model) =>
    Collapsible(h, {
      props: { open: model.open },
      onToggled: (open) => DetailsMessage.ToggledDetails({ open }),
      trigger: ["Shipping details"],
      children: [h.p("Standard shipping takes 3 to 5 days.")],
    }),
});

const HintMessage = UiSchema.TaggedEnum({
  ToggledHint: {},
  RequestedOpenHint: {},
  RequestedCloseHint: {},
});

const Hint = Html.component({
  name: "Hint",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: HintMessage,
}).make({
  init: () => ({ open: false }),
  update: {
    ToggledHint: ($) => $.evolve({ open: !$.model.open }),
    RequestedOpenHint: ($) => $.evolve({ open: true }),
    RequestedCloseHint: ($) => $.evolve({ open: false }),
  },
  view: (h, model) =>
    h.div(
      Button(h, { onPress: HintMessage.ToggledHint() }).children("Toggle hint"),
      Tooltip(h, {
        props: { open: model.open },
        onRequestOpen: () => HintMessage.RequestedOpenHint(),
        onRequestClose: () => HintMessage.RequestedCloseHint(),
        trigger: h.button.attr("aria-label", "Shortcut").children("B"),
        children: ["Bold"],
      })
    ),
});

const List = Html.component({
  name: "List",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ScrollArea(h, { children: [h.ul.children(h.li.children("One"))] }),
});

it.layer(TestHost.layer(), { buildPerTest: true })(
  "overlay primitives",
  (test) => {
    test.effect(
      "Sheet opens from its trigger, is named by its title and closes",
      () =>
        Effect.gen(function* opensSheet() {
          const play = yield* HtmlPlay.make(Settings, {});

          const trigger = HtmlLocator.role("button", { name: "Open settings" });

          yield* play
            .expect(trigger)
            .toHaveAttribute("aria-haspopup", "dialog");
          yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
          yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent();

          yield* play.click(trigger);

          const dialog = HtmlLocator.role("dialog", { name: "Settings" });

          yield* play.expect(dialog).toExist();
          yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true");
          yield* play
            .expect(Locator.attr("data-slot", "sheet-title"))
            .toHaveText("Settings");
          yield* play
            .expect(Locator.attr("data-slot", "sheet-description"))
            .toHaveText("Preferences");
          yield* play.expect(Locator.text("Body")).toExist();

          yield* play.click(HtmlLocator.role("button", { name: "Close" }));

          yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent();
          yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
        })
    );

    test.effect("Select opens, names its trigger and closes on Escape", () =>
      Effect.gen(function* opensSelect() {
        const play = yield* HtmlPlay.make(CategoryPicker, {});

        const trigger = HtmlLocator.role("combobox", { name: "Category" });

        yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
        yield* play.expect(Locator.text("Beta")).toExist();

        yield* play.click(trigger);

        yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true");
        yield* play
          .expect(HtmlLocator.role("option", { name: "Alpha" }))
          .toExist();
        yield* play
          .expect(HtmlLocator.role("option", { name: "Beta" }))
          .toExist();

        yield* play.keydown(trigger, "Escape");

        yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
        yield* play
          .expect(HtmlLocator.role("option", { name: "Alpha" }))
          .toBeAbsent();
        yield* play.expect(trigger).toBeFocused();
      })
    );

    test.effect("Select picks an option and reports it", () =>
      Effect.gen(function* picksOption() {
        const play = yield* HtmlPlay.make(CategoryPicker, {});

        const trigger = HtmlLocator.role("combobox", { name: "Category" });

        yield* play.click(trigger);
        yield* play.click(HtmlLocator.role("option", { name: "Alpha" }));

        yield* play.expect(Locator.text("Alpha")).toExist();
        yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
      })
    );

    test.effect("Menu opens, shows its radio items and closes on Escape", () =>
      Effect.gen(function* opensMenu() {
        const play = yield* HtmlPlay.make(LanguageMenu, {});

        const trigger = HtmlLocator.role("button", { name: "Language" });

        yield* play.expect(trigger).toHaveAttribute("aria-haspopup", "menu");
        yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
        yield* play.expect(HtmlLocator.role("menu")).toBeAbsent();

        yield* play.click(trigger);

        yield* play.expect(HtmlLocator.role("menu")).toExist();
        yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true");
        yield* play.expect(HtmlLocator.role("menuitemradio")).toHaveCount(2);
        yield* play
          .expect(Locator.attr("data-value", "ro"))
          .toHaveAttribute("aria-checked", "true");
        yield* play
          .expect(Locator.attr("data-value", "en"))
          .toHaveAttribute("aria-checked", "false");

        yield* play.focus(Locator.attr("data-value", "en"));
        yield* play.keydown(Locator.attr("data-value", "en"), "Escape");

        yield* play.expect(HtmlLocator.role("menu")).toBeAbsent();
        yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
      })
    );

    test.effect("Menu picks an item", () =>
      Effect.gen(function* picksMenuItem() {
        const play = yield* HtmlPlay.make(LanguageMenu, {});

        yield* play.click(HtmlLocator.role("button", { name: "Language" }));
        yield* play.click(Locator.attr("data-value", "en"));

        yield* play.expect(HtmlLocator.role("menu")).toBeAbsent();
        yield* play.expect(Locator.text("English")).toExist();
      })
    );

    test.effect(
      "Collapsible toggles its panel and points its trigger at it",
      () =>
        Effect.gen(function* togglesDetails() {
          const play = yield* HtmlPlay.make(Details, {});

          const trigger = HtmlLocator.role("button", {
            name: "Shipping details",
          });

          yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
          yield* play
            .expect(Locator.text("Standard shipping takes 3 to 5 days."))
            .toBeAbsent();

          yield* play.click(trigger);

          yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true");
          yield* play
            .expect(Locator.text("Standard shipping takes 3 to 5 days."))
            .toExist();
          yield* play.expect(trigger).toHaveAttribute("aria-controls", /.+/u);

          yield* play.click(trigger);

          yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
          yield* play
            .expect(Locator.text("Standard shipping takes 3 to 5 days."))
            .toBeAbsent();
          yield* play.expect(trigger).toBeFocused();
        })
    );

    test.effect("Tooltip shows its content while open", () =>
      Effect.gen(function* showsTooltip() {
        const play = yield* HtmlPlay.make(Hint, {});

        yield* play.expect(HtmlLocator.role("tooltip")).toBeAbsent();

        yield* play.click(HtmlLocator.role("button", { name: "Toggle hint" }));

        yield* play.expect(HtmlLocator.role("tooltip")).toHaveText("Bold");
        yield* play
          .expect(HtmlLocator.role("button", { name: "Shortcut" }))
          .toHaveAttribute("aria-describedby", /.+/u);

        yield* play.click(HtmlLocator.role("button", { name: "Toggle hint" }));

        yield* play.expect(HtmlLocator.role("tooltip")).toBeAbsent();
      })
    );

    test.effect("ScrollArea renders its viewport and content", () =>
      Effect.gen(function* rendersScrollArea() {
        const play = yield* HtmlPlay.make(List, {});

        yield* play.expect(Locator.attr("data-slot", "scroll-area")).toExist();
        yield* play
          .expect(Locator.attr("data-slot", "scroll-area-viewport"))
          .toExist();
        yield* play.expect(Locator.text("One")).toExist();
        yield* play
          .expect(Locator.attr("data-slot", "scroll-area-scrollbar"))
          .toExist();
      })
    );
  }
);
