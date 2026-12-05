import { Query } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { I18n, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { addCategory } from "@/lib/db/category-write.ts";
import { addCustomQuestion } from "@/lib/db/custom-questions.ts";
import { recordAnswer } from "@/lib/db/progress.ts";
import { createUserStore } from "@/lib/db/store.ts";

import { CategoryPanel } from "./CategoryPanel.ts";

const panelLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Query.layer()
  ).pipe(Layer.provideMerge(TestHost.layer()));

const deleteRow = () => HtmlLocator.role("button", { name: "Șterge" });

const dialog = () => HtmlLocator.role("alertdialog");

const confirmButton = () =>
  Locator.inside(
    dialog(),
    HtmlLocator.role("button", { name: "Șterge categoria" })
  );

const slider = () =>
  HtmlLocator.role("slider", { name: "Glisează pentru a confirma ștergerea" });

describe(CategoryPanel, () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("deletes a non-empty category through the slide", () => {
    const store = createUserStore();

    return Effect.gen(function* deletesCategory() {
      addCategory({ ro: "Categoria mea" }, store, { id: "mycat" });
      const question = yield* Effect.promise(
        async () =>
          await addCustomQuestion(
            {
              categoria: "mycat",
              correct: ["a"],
              q: { text: { ro: "Întrebare" } },
              ans: {
                a: { text: { ro: "A" } },
                b: { text: { ro: "B" } },
              },
              id: "mycat-custom-1",
            },
            store
          )
      );
      recordAnswer(question.id, true, store);
      recordAnswer(question.id, false, store);

      const play = yield* HtmlPlay.make(CategoryPanel, {});

      yield* play.expect(Locator.text("Categoria mea")).toExist();
      yield* play.click(deleteRow());

      yield* play.expect(dialog()).toExist();
      yield* play.expect(Locator.text("Întrebări")).toExist();
      yield* play.expect(Locator.text("Întrebări cu răspuns")).toExist();
      yield* play.expect(Locator.text("Încercări")).toExist();
      yield* play.expect(slider()).toExist();
      yield* play.expect(confirmButton()).toBeDisabled(true);

      yield* play.type(slider(), "40");
      yield* play.change(slider(), "40");

      yield* play.expect(slider()).toHaveValue("0");
      yield* play.expect(confirmButton()).toBeDisabled(true);

      yield* play.keydown(slider(), "End");

      yield* play.expect(slider()).toHaveValue("100");
      yield* play.expect(confirmButton()).toBeDisabled(false);

      yield* play.click(confirmButton());

      yield* play.expect(dialog()).toBeAbsent();
      yield* play.expect(Locator.text("Categorie ștearsă.")).toExist();
      yield* play.expect(Locator.text("Categoria mea")).toBeAbsent();
      assert.isFalse(store.hasRow("categories", "mycat"));
      assert.isFalse(store.hasRow("customQuestions", question.id));
      assert.isFalse(store.hasRow("progress", question.id));
    }).pipe(Effect.scoped, Effect.provide(panelLayer(store)));
  });

  it.effect("renames a category without changing its id", () => {
    const store = createUserStore();

    return Effect.gen(function* renamesCategory() {
      addCategory({ ro: "Vechi" }, store, { id: "renamecat" });

      const play = yield* HtmlPlay.make(CategoryPanel, {});

      yield* play.click(HtmlLocator.role("button", { name: "Editează" }));
      yield* play
        .expect(HtmlLocator.role("textbox", { name: "Nume" }))
        .toBeFocused();
      yield* play.type(HtmlLocator.role("textbox", { name: "Nume" }), "Nou");
      yield* play.click(
        HtmlLocator.role("button", { name: "Salvează modificările" })
      );

      yield* play.expect(Locator.text("Nou")).toExist();
      yield* play.expect(Locator.text("Categorie actualizată.")).toExist();
      assert.strictEqual(
        store.getCell("categories", "renamecat", "labelRo"),
        "Nou"
      );
      assert.isTrue(store.hasRow("categories", "renamecat"));
    }).pipe(Effect.scoped, Effect.provide(panelLayer(store)));
  });

  it.effect("submits a rename with Enter in the name field", () => {
    const store = createUserStore();

    return Effect.gen(function* submitsOnEnter() {
      addCategory({ ro: "Vechi" }, store, { id: "renamecat" });

      const play = yield* HtmlPlay.make(CategoryPanel, {});

      const name = HtmlLocator.role("textbox", { name: "Nume" });

      yield* play.click(HtmlLocator.role("button", { name: "Editează" }));
      yield* play.type(name, "Nou");
      yield* play.keydown(name, "Enter");

      assert.strictEqual(
        store.getCell("categories", "renamecat", "labelRo"),
        "Nou"
      );
      yield* play.expect(Locator.text("Categorie actualizată.")).toExist();
    }).pipe(Effect.scoped, Effect.provide(panelLayer(store)));
  });

  it.effect("deletes an empty category with a plain confirm", () => {
    const store = createUserStore();

    return Effect.gen(function* deletesEmptyCategory() {
      addCategory({ ro: "Goală" }, store, { id: "emptycat" });

      const play = yield* HtmlPlay.make(CategoryPanel, {});

      yield* play.click(deleteRow());

      yield* play.expect(dialog()).toExist();
      yield* play.expect(slider()).toBeAbsent();
      yield* play.expect(confirmButton()).toBeDisabled(false);

      yield* play.click(confirmButton());

      yield* play.expect(dialog()).toBeAbsent();
      yield* play.expect(Locator.text("Categorie ștearsă.")).toExist();
      yield* play.expect(Locator.text("Goală")).toBeAbsent();
      assert.isFalse(store.hasRow("categories", "emptycat"));
    }).pipe(Effect.scoped, Effect.provide(panelLayer(store)));
  });
});
