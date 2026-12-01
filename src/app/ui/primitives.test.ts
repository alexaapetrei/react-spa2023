import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { Badge } from "./badge.ts";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbSeparatorIcon,
} from "./breadcrumb.ts";
import { Button } from "./button.ts";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card.ts";
import { Image, StoredImage } from "./image.ts";
import { Input } from "./input.ts";
import { Label } from "./label.ts";
import { Progress } from "./progress.ts";
import { Separator } from "./separator.ts";
import { Skeleton } from "./skeleton.ts";
import { Textarea } from "./textarea.ts";

const FormMessage = UiSchema.TaggedEnum({
  UpdatedName: { value: Schema.String },
  UpdatedNotes: { value: Schema.String },
  ClickedSave: {},
});

const Form = Html.component({
  name: "Form",
  model: Schema.Struct({
    name: Schema.String,
    notes: Schema.String,
    saved: Schema.Boolean,
  }),
  message: FormMessage,
}).make({
  init: () => ({ name: "Ada", notes: "Hello", saved: false }),
  update: {
    UpdatedName: ($, { value }) => $.evolve({ name: value }),
    UpdatedNotes: ($, { value }) => $.evolve({ notes: value }),
    ClickedSave: ($) => $.evolve({ saved: true }),
  },
  view: (h, model) =>
    h.div(
      Card(h, { size: "sm" }).children(
        CardHeader(h).children(
          CardTitle(h).children("Profile"),
          CardDescription(h).children("Your details")
        ),
        CardContent(h).children(
          Label(h, { for: "name" }).children("Name"),
          Input(h, {
            value: model.name,
            type: "text",
            onUpdate: ({ value }) => FormMessage.UpdatedName({ value }),
          })
            .attr("id", "name")
            .attr("aria-label", "Name"),
          Label(h, { for: "notes" }).children("Notes"),
          Textarea(h, {
            value: model.notes,
            rows: 3,
            onUpdate: ({ value }) => FormMessage.UpdatedNotes({ value }),
          })
            .attr("id", "notes")
            .attr("aria-label", "Notes")
        ),
        CardFooter(h).children(
          Button(h, {
            onPress: FormMessage.ClickedSave(),
          }).children("Save"),
          Button(h, { props: { disabled: true } }).children("Disabled"),
          Button(h, {
            props: { disabled: true, focusableWhenDisabled: true },
          }).children("Busy"),
          Badge(h, { variant: "secondary" }).children("Saved")
        )
      ),
      Separator(h),
      Separator(h, { orientation: "vertical", decorative: false }),
      Skeleton(h, { class: "h-4 w-10" }).attr("aria-label", "Loading"),
      Progress(h, { value: 40, label: "Upload" }),
      Breadcrumb(h).children(
        BreadcrumbList(h).children(
          BreadcrumbItem(h).children(h.a.attr("href", "/").children("Home")),
          BreadcrumbSeparator(h).children(BreadcrumbSeparatorIcon(h)),
          BreadcrumbItem(h).children(BreadcrumbPage(h).children("Sets"))
        )
      ),
      Image(h, { alt: "Bear", src: "/bear2023.svg" }),
      StoredImage(h, { alt: "Media", src: undefined }),
      StoredImage(h, { alt: "Media", src: "/media/1.png" }),
      h.p.children(model.saved ? "saved" : "idle")
    ),
});

it.layer(TestHost.layer(), { buildPerTest: true })(
  "design primitives",
  (test) => {
    test.effect("renders the Button with its variant and press message", () =>
      Effect.gen(function* rendersButton() {
        const play = yield* HtmlPlay.make(Form, {});

        const save = HtmlLocator.role("button", { name: "Save" });

        yield* play.expect(save).toHaveAttribute("data-slot", "button");
        yield* play.expect(save).toHaveAttribute("data-variant", "default");
        yield* play.expect(save).toHaveAttribute("data-size", "default");
        yield* play.expect(save).toHaveAttribute("class", /group\/button/u);
        yield* play.expect(save).toHaveAttribute("type", "button");

        yield* play.click(save);

        yield* play.expect(Locator.text("saved")).toExist();
        yield* play.expect(save).toBeFocused();
      })
    );

    test.effect(
      "keeps a disabled Button out of order or focusable when asked",
      () =>
        Effect.gen(function* rendersDisabledButtons() {
          const play = yield* HtmlPlay.make(Form, {});

          const disabled = HtmlLocator.role("button", { name: "Disabled" });
          const busy = HtmlLocator.role("button", { name: "Busy" });

          yield* play.expect(disabled).toBeDisabled(true);
          yield* play.expect(disabled).toHaveAttribute("data-disabled", "");

          yield* play.expect(busy).toBeDisabled(false);
          yield* play.expect(busy).toHaveAttribute("aria-disabled", "true");
          yield* play.expect(busy).toHaveAttribute("data-disabled", "");
        })
    );

    test.effect("renders the Card structure and slots", () =>
      Effect.gen(function* rendersCard() {
        const play = yield* HtmlPlay.make(Form, {});

        yield* play
          .expect(Locator.attr("data-slot", "card"))
          .toHaveAttribute("data-size", "sm");
        yield* play
          .expect(Locator.attr("data-slot", "card-title"))
          .toHaveText("Profile");
        yield* play
          .expect(Locator.attr("data-slot", "card-description"))
          .toHaveText("Your details");
        yield* play.expect(Locator.attr("data-slot", "card-content")).toExist();
        yield* play.expect(Locator.attr("data-slot", "card-footer")).toExist();
      })
    );

    test.effect("types into the Input and the Textarea", () =>
      Effect.gen(function* typesIntoFields() {
        const play = yield* HtmlPlay.make(Form, {});

        const name = HtmlLocator.role("textbox", { name: "Name" });
        const notes = HtmlLocator.role("textbox", { name: "Notes" });

        yield* play.expect(name).toHaveValue("Ada");
        yield* play.type(name, "Grace");
        yield* play.expect(name).toHaveValue("Grace");

        yield* play.expect(notes).toHaveValue("Hello");
        yield* play.type(notes, "World");
        yield* play.expect(notes).toHaveValue("World");

        yield* play.expect(name).toHaveAttribute("data-slot", "input");
        yield* play.expect(notes).toHaveAttribute("data-slot", "textarea");
        yield* play.expect(notes).toHaveAttribute("rows", "3");
      })
    );

    test.effect("renders Separators with the right orientation and role", () =>
      Effect.gen(function* rendersSeparators() {
        const play = yield* HtmlPlay.make(Form, {});

        yield* play
          .expect(Locator.attr("data-orientation", "horizontal"))
          .toHaveAttribute("role", "none");
        yield* play
          .expect(Locator.attr("data-orientation", "vertical"))
          .toHaveAttribute("role", "separator");
        yield* play
          .expect(Locator.attr("data-orientation", "vertical"))
          .toHaveAttribute("aria-orientation", "vertical");
      })
    );

    test.effect("renders Skeleton and the Progress value", () =>
      Effect.gen(function* rendersStatus() {
        const play = yield* HtmlPlay.make(Form, {});

        yield* play
          .expect(Locator.attr("data-slot", "skeleton"))
          .toHaveAttribute("class", /animate-pulse/u);

        const bar = HtmlLocator.role("progressbar", { name: "Upload" });

        yield* play.expect(bar).toHaveAttribute("aria-valuenow", "40");
        yield* play
          .expect(Locator.attr("data-slot", "progress-indicator"))
          .toHaveStyle({
            width: "40%",
          });
        yield* play
          .expect(Locator.attr("data-slot", "progress"))
          .toHaveAttribute("class", /h-1/u);
      })
    );

    test.effect("renders the Breadcrumb and marks the current page", () =>
      Effect.gen(function* rendersBreadcrumb() {
        const play = yield* HtmlPlay.make(Form, {});

        yield* play
          .expect(HtmlLocator.role("navigation", { name: "breadcrumb" }))
          .toExist();
        yield* play
          .expect(Locator.attr("data-slot", "breadcrumb-page"))
          .toHaveAttribute("aria-current", "page");
        yield* play
          .expect(Locator.attr("data-slot", "breadcrumb-separator"))
          .toHaveAttribute("aria-hidden", "true");
      })
    );

    test.effect("renders Images and skips a StoredImage without a source", () =>
      Effect.gen(function* rendersImages() {
        const play = yield* HtmlPlay.make(Form, {});

        yield* play
          .expect(HtmlLocator.role("img", { name: "Bear" }))
          .toHaveAttribute("src", "/bear2023.svg");
        yield* play
          .expect(HtmlLocator.role("img", { name: "Media" }))
          .toHaveAttribute("src", "/media/1.png");
        yield* play.expect(Locator.attr("data-slot", "skeleton")).toExist();
      })
    );
  }
);
