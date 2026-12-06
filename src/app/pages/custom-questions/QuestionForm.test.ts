import { HtmlCommand } from "@effect/ui/html";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, Story, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";
import type { MergeableStore } from "tinybase";
import { beforeEach, describe } from "vite-plus/test";

import { Categories } from "@/app/queries/Categories.ts";
import { CustomQuestions } from "@/app/queries/CustomQuestions.ts";
import { I18n, LANGUAGE_STORAGE_KEY, createI18n } from "@/app/services/i18n.ts";
import { UserData } from "@/app/services/user-data.ts";
import type { UserDataShape } from "@/app/services/user-data.ts";
import { UserStore } from "@/app/services/user-store.ts";
import { addCategory } from "@/lib/db/category-write";
import { loadCorpus } from "@/lib/db/corpus/corpus";
import {
  addCustomQuestion,
  customQuestionsSnapshot,
} from "@/lib/db/custom-questions";
import { hasMedia } from "@/lib/db/media";
import {
  questionEditsSnapshot,
  saveQuestionEdit,
} from "@/lib/db/question-edits";
import { createUserStore } from "@/lib/db/store";
import { LANGUAGES } from "@/lib/db/types";

import { QuestionForm, QuestionFormMessage } from "./QuestionForm.ts";

const formLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Categories.layerFor(store),
    CustomQuestions.layerFor(store)
  ).pipe(Layer.provideMerge(TestHost.layer()));

const failingUserData: UserDataShape = {
  mediaUrl: () => Stream.empty,
  uploadImage: () => Effect.die(new Error("Quota exceeded.")),
  recordAnswer: () => Effect.void,
  resetProgress: () => Effect.void,
  resetAllProgress: () => Effect.void,
  saveCustomQuestion: () => Effect.die(new Error("Quota exceeded.")),
  deleteCustomQuestion: () => Effect.void,
  restoreCustomQuestion: () => Effect.void,
  saveQuestionEdit: () => Effect.die(new Error("Quota exceeded.")),
  deleteQuestionEdit: () => Effect.void,
  restoreQuestionEdit: () => Effect.void,
  importSet: () => Effect.succeed(0),
  exportSet: () => Effect.succeed(new Blob()),
};

const failingLayer = () => {
  const store = createUserStore();
  return Layer.mergeAll(
    I18n.layerFor(createI18n()),
    Layer.succeed(UserData, failingUserData),
    UserStore.layerFor(store),
    Categories.layerFor(store),
    CustomQuestions.layerFor(store)
  ).pipe(Layer.provideMerge(TestHost.layer()));
};

const categoriesLayer = (store: MergeableStore) =>
  Layer.mergeAll(
    I18n.layerFor(createI18n()),
    UserData.layerFor(store),
    UserStore.layerFor(store),
    Categories.layerFor(store),
    CustomQuestions.layerFor(store)
  ).pipe(Layer.provideMerge(TestHost.layer()));

const questionField = () => HtmlLocator.role("textbox", { name: "Întrebarea" });

const categoryField = () => HtmlLocator.role("combobox", { name: "Categoria" });

const languageGroup = () =>
  HtmlLocator.role("group", { name: "Question content language" });

const languageButton = (name: string) =>
  Locator.inside(languageGroup(), HtmlLocator.role("button", { name }));

const answerField = (letter: string) =>
  HtmlLocator.placeholder(`Varianta ${letter}`);

const answerGroup = (letter: string) =>
  HtmlLocator.role("group", { name: `Varianta ${letter}` });

const correctButton = (letter: string) =>
  Locator.inside(
    answerGroup(letter),
    HtmlLocator.role("button", { name: "Marchează ca răspuns corect" })
  );

const saveButton = () =>
  HtmlLocator.role("button", { name: "Salvează întrebarea" });

const updateButton = () =>
  HtmlLocator.role("button", { name: "Actualizează întrebarea" });

const alert = () => Locator.attr("role", "alert");

const questionsOf = (store: MergeableStore) => customQuestionsSnapshot(store);

describe("Question form", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.effect("creates a question through the service", () => {
    const store = createUserStore();

    return Effect.gen(function* createsQuestion() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.expect(categoryField()).toHaveValue("a");
      yield* play
        .expect(HtmlLocator.role("textbox", { name: /Varianta A/u }))
        .toExist();
      yield* play.type(questionField(), "Capitala Franței?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");

      yield* play.click(correctButton("A"));
      yield* play
        .expect(correctButton("A"))
        .toHaveAttribute("aria-pressed", "true");

      yield* play.click(saveButton());

      const questions = questionsOf(store);

      assert.strictEqual(questions.length, 1);

      const [question] = questions;

      assert.isDefined(question);

      if (question === undefined) {
        return;
      }

      assert.strictEqual(question.categoria, "a");
      assert.strictEqual(question.primaryLang, "ro");
      assert.strictEqual(question.v, "a");
      assert.strictEqual(question.content.ro?.q.text, "Capitala Franței?");
      assert.strictEqual(question.content.ro?.ans.a?.text, "Paris");
      assert.strictEqual(question.content.ro?.ans.b?.text, "Lyon");
      assert.deepStrictEqual(
        play.root.emitted.findLast((event) => event._tag === "Saved"),
        {
          _tag: "Saved",
          id: question.id,
          label: "Capitala Franței?",
        }
      );
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("focuses the answer it just added", () =>
    Effect.gen(function* focusesAddedAnswer() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.expect(answerField("C")).toBeAbsent();

      yield* play.click(
        HtmlLocator.role("button", { name: "Adaugă variantă" })
      );

      yield* play.expect(answerField("C")).toBeFocused();
    }).pipe(Effect.scoped, Effect.provide(formLayer(createUserStore())))
  );

  it.effect("picks a category with the native select", () => {
    const store = createUserStore();

    return Effect.gen(function* picksCategory() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.change(categoryField(), "b");
      yield* play.type(questionField(), "Capitala Franței?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(correctButton("A"));
      yield* play.click(saveButton());

      const [question] = questionsOf(store);

      assert.strictEqual(question?.categoria, "b");
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect(
    "saves under the category passed by the page without a select",
    () => {
      const store = createUserStore();
      addCategory({ ro: "Categoria mea" }, store, { id: "emptycat" });

      return Effect.gen(function* savesUnderPageCategory() {
        const play = yield* HtmlPlay.make(QuestionForm, {
          category: "emptycat",
        });

        yield* play.expect(categoryField()).toBeAbsent();
        yield* play.type(questionField(), "Capitala Franței?");
        yield* play.type(answerField("A"), "Paris");
        yield* play.type(answerField("B"), "Lyon");
        yield* play.click(correctButton("A"));
        yield* play.click(saveButton());

        const [question] = questionsOf(store);

        assert.strictEqual(question?.categoria, "emptycat");
      }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
    }
  );

  it.effect("blocks submission while an existing question loads", () =>
    Effect.gen(function* waitsForQuestion() {
      const story = yield* Story.make(QuestionForm, { questionId: "saved-id" });
      story.keepPending("categories");
      story.keepPending("customQuestions");

      assert.strictEqual(story.model.editingId, "saved-id");
      story.send(QuestionFormMessage.SubmittedForm());
      assert.strictEqual(story.model.status, "idle");
      story.send(
        QuestionFormMessage.FailedLoadSource({
          reason: "custom.errors.storage",
        })
      );
      story.send(QuestionFormMessage.SubmittedForm());
      assert.isTrue(story.model.sourceFailed);
      assert.strictEqual(story.model.status, "idle");
    }).pipe(Effect.scoped, Effect.provide(formLayer(createUserStore())))
  );

  it.effect("pre-fills the fields from a stored question", () => {
    const store = createUserStore();

    return Effect.gen(function* preFillsQuestion() {
      const userData = yield* UserData;
      const stored = yield* userData.saveCustomQuestion({
        categoria: "b",
        correct: ["b"],
        q: { text: { ro: "Întrebare salvată" } },
        ans: {
          a: { text: { ro: "Greșit" } },
          b: { text: { ro: "Corect" } },
        },
      });

      const play = yield* HtmlPlay.make(QuestionForm, {
        questionId: stored.id,
      });

      yield* play.expect(questionField()).toHaveValue("Întrebare salvată");
      yield* play.expect(answerField("A")).toHaveValue("Greșit");
      yield* play.expect(answerField("B")).toHaveValue("Corect");
      yield* play
        .expect(correctButton("A"))
        .toHaveAttribute("aria-pressed", "false");
      yield* play
        .expect(correctButton("B"))
        .toHaveAttribute("aria-pressed", "true");
      yield* play.expect(updateButton()).toExist();
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("uploads an answer image through the media helpers", () => {
    const store = createUserStore();

    return Effect.gen(function* uploadsImage() {
      const play = yield* HtmlPlay.make(QuestionForm, {});
      const file = new File(
        [Uint8Array.from([137, 80, 78, 71])],
        "answer.png",
        {
          type: "image/png",
        }
      );

      yield* play.fire(
        Locator.inside(answerGroup("A"), HtmlLocator.label("Adaugă imagine")),
        "change",
        { files: [file] }
      );
      yield* play.type(answerField("A"), "Paris");
      yield* play.click(correctButton("A"));

      const imageId = play.root.model()?.answers[0]?.imageId;

      assert.isDefined(imageId);

      if (imageId === null || imageId === undefined) {
        return;
      }

      assert.isTrue(yield* Effect.promise(async () => await hasMedia(imageId)));
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("keeps correct answer keys aligned when answers change", () =>
    Effect.gen(function* alignsAnswerKeys() {
      const story = yield* Story.make(QuestionForm, {});
      story.keepPending("categories");
      story.keepPending("customQuestions");

      story.send(QuestionFormMessage.PressedAddAnswer());
      story.resolve(HtmlCommand.Focus, { found: true });

      assert.strictEqual(story.model.answers.length, 3);

      story.send(QuestionFormMessage.ToggledCorrectAnswer({ key: "b" }));

      assert.deepStrictEqual(story.model.correct, ["b"]);

      story.send(QuestionFormMessage.PressedRemoveAnswer({ index: 0 }));

      assert.strictEqual(story.model.answers.length, 2);
      assert.deepStrictEqual(story.model.correct, ["a"]);

      story.send(QuestionFormMessage.PressedAddAnswer());
      story.resolve(HtmlCommand.Focus, { found: true });
      story.send(QuestionFormMessage.ToggledCorrectAnswer({ key: "c" }));
      story.send(QuestionFormMessage.ToggledCorrectAnswer({ key: "a" }));
      story.send(QuestionFormMessage.PressedRemoveAnswer({ index: 1 }));

      assert.deepStrictEqual(story.model.correct, ["b"]);
    })
  );

  it.effect("adds and removes an answer through the buttons", () => {
    const store = createUserStore();

    return Effect.gen(function* editsAnswers() {
      const play = yield* HtmlPlay.make(QuestionForm, {});
      const addAnswer = HtmlLocator.role("button", { name: "Adaugă variantă" });

      yield* play.expect(answerField("C")).toBeAbsent();

      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(addAnswer);

      yield* play.expect(answerField("C")).toExist();
      yield* play.type(answerField("C"), "Marseille");

      yield* play.click(
        Locator.inside(
          answerGroup("C"),
          HtmlLocator.role("button", { name: "Șterge varianta" })
        )
      );
      yield* play.click(
        Locator.inside(
          HtmlLocator.role("alertdialog"),
          HtmlLocator.role("button", { name: "Șterge varianta" })
        )
      );

      yield* play.expect(answerField("C")).toBeAbsent();
      yield* play.expect(answerField("B")).toHaveValue("Lyon");
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("reports a missing question text", () => {
    const store = createUserStore();

    return Effect.gen(function* needsQuestionText() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(correctButton("A"));
      yield* play.click(saveButton());

      yield* play.expect(alert()).toHaveText("Enunțul este obligatoriu.");
      yield* play
        .expect(questionField())
        .toHaveAttribute("aria-invalid", "true");
      yield* play
        .expect(questionField())
        .toHaveAttribute("aria-describedby", /error/u);
      yield* play.expect(questionField()).toBeFocused();
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("reports fewer than two answers", () => {
    const store = createUserStore();

    return Effect.gen(function* needsTwoAnswers() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.type(questionField(), "Capitala Franței?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.click(correctButton("A"));
      yield* play.click(saveButton());

      yield* play
        .expect(alert())
        .toHaveText("Completează cel puțin două variante.");
      yield* play
        .expect(answerField("A"))
        .toHaveAttribute("aria-invalid", "true");
      yield* play
        .expect(answerField("A"))
        .toHaveAttribute("aria-describedby", /error/u);
      yield* play.expect(answerField("A")).toBeFocused();
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("reports a question without a correct answer", () => {
    const store = createUserStore();

    return Effect.gen(function* needsCorrectAnswer() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.type(questionField(), "Capitala Franței?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(saveButton());

      yield* play
        .expect(alert())
        .toHaveText("Alege cel puțin un răspuns corect.");
      yield* play
        .expect(answerField("A"))
        .toHaveAttribute("aria-invalid", "true");
      yield* play.expect(answerField("A")).toBeFocused();
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("clears the correct answer warning once one is picked", () => {
    const store = createUserStore();

    return Effect.gen(function* clearsCorrectWarning() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.type(questionField(), "Capitala Franței?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(saveButton());

      yield* play
        .expect(alert())
        .toHaveText("Alege cel puțin un răspuns corect.");

      yield* play.click(correctButton("A"));

      yield* play.expect(alert()).toBeAbsent();
      yield* play
        .expect(questionField())
        .toHaveAttribute("aria-invalid", false);
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("keeps each language's text when the language toggles", () => {
    const store = createUserStore();

    return Effect.gen(function* switchesLanguages() {
      const play = yield* HtmlPlay.make(QuestionForm, {});
      const languages = HtmlLocator.role("group", {
        name: "Question content language",
      });
      const german = Locator.inside(
        languages,
        HtmlLocator.role("button", { name: "Deutsch" })
      );
      const romanian = Locator.inside(
        languages,
        HtmlLocator.role("button", { name: "Română" })
      );

      yield* play.expect(romanian).toHaveAttribute("aria-pressed", "true");
      yield* play.expect(romanian).toHaveAttribute("tabindex", "0");

      yield* play.type(questionField(), "Română");
      yield* play.click(german);

      yield* play.expect(german).toHaveAttribute("aria-pressed", "true");
      yield* play.expect(romanian).toHaveAttribute("aria-pressed", "false");
      yield* play.expect(questionField()).toHaveValue("");

      yield* play.type(questionField(), "Frage");
      yield* play.click(romanian);

      yield* play.expect(questionField()).toHaveValue("Română");

      yield* play.click(german);

      yield* play.expect(questionField()).toHaveValue("Frage");
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("defaults the primary language to the UI language", () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "de");
    const store = createUserStore();

    return Effect.gen(function* defaultsPrimaryLanguage() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.expect(languageButton("Deutsch")).toExist();
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("infers the primary language from the question", () => {
    const store = createUserStore();

    return Effect.gen(function* savesPrimaryLanguage() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.click(languageButton("English"));
      yield* play.type(questionField(), "Capital of France?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(correctButton("A"));
      yield* play.click(saveButton());

      const [question] = questionsOf(store);

      assert.strictEqual(question?.primaryLang, "en");
      assert.strictEqual(question?.content.en?.q.text, "Capital of France?");
      assert.isUndefined(question?.content.ro);
      assert.strictEqual(question?.content.en?.ans.a?.text, "Paris");
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("refuses to save an incomplete translation", () => {
    const store = createUserStore();

    return Effect.gen(function* refusesPartialTranslation() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.type(questionField(), "Capitala Franței?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(correctButton("A"));
      yield* play.click(languageButton("Deutsch"));
      yield* play.type(questionField(), "Hauptstadt Frankreichs?");
      yield* play.click(saveButton());

      yield* play
        .expect(alert())
        .toHaveText(
          "Completează întrebarea și fiecare variantă în această limbă sau șterge traducerea."
        );
      assert.strictEqual(questionsOf(store).length, 0);
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("rejects a file that is not an image", () => {
    const store = createUserStore();

    return Effect.gen(function* rejectsNonImage() {
      const play = yield* HtmlPlay.make(QuestionForm, {});
      const file = new File(["not an image"], "notes.txt", {
        type: "text/plain",
      });

      yield* play.fire(
        Locator.inside(answerGroup("A"), HtmlLocator.label("Adaugă imagine")),
        "change",
        { files: [file] }
      );

      yield* play
        .expect(alert())
        .toHaveText("Imaginea nu a putut fi procesată. Încearcă altă imagine.");
      assert.isNull(play.root.model()?.answers[0]?.imageId ?? null);
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("surfaces an error when the save fails", () =>
    Effect.gen(function* failsSave() {
      const play = yield* HtmlPlay.make(QuestionForm, {});

      yield* play.type(questionField(), "Capitala Franței?");
      yield* play.type(answerField("A"), "Paris");
      yield* play.type(answerField("B"), "Lyon");
      yield* play.click(correctButton("A"));
      yield* play.click(saveButton());

      yield* play
        .expect(alert())
        .toHaveText(
          "Nu s-a putut salva în spațiul browserului. Verifică spațiul disponibil și încearcă din nou."
        );
      yield* play.expect(questionField()).toHaveValue("Capitala Franței?");
      yield* play
        .expect(questionField())
        .toHaveAttribute("aria-invalid", false);
    }).pipe(Effect.scoped, Effect.provide(failingLayer()))
  );

  it.effect("shows every language the category has questions in", () =>
    Effect.gen(function* showsCategoryLanguages() {
      const play = yield* HtmlPlay.make(QuestionForm, { category: "a" });

      for (const name of ["Română", "English", "Deutsch", "Magyar"]) {
        yield* play.expect(languageButton(name)).toExist();
      }
    }).pipe(Effect.scoped, Effect.provide(categoriesLayer(createUserStore())))
  );

  it.effect("shows only the languages a built-in category has content in", () =>
    Effect.gen(function* showsDanLanguages() {
      const play = yield* HtmlPlay.make(QuestionForm, { category: "dan" });

      yield* play.expect(languageButton("Română")).toExist();
      yield* play.expect(languageButton("English")).toBeAbsent();
      yield* play.expect(languageButton("Deutsch")).toBeAbsent();
      yield* play.expect(languageButton("Magyar")).toBeAbsent();
      yield* play
        .expect(HtmlLocator.role("button", { name: "Add language" }))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(categoriesLayer(createUserStore())))
  );

  it.effect("shows only the languages a custom category has labels for", () => {
    const store = createUserStore();
    const category = addCategory({ en: "Bikes", de: "Räder" }, store);

    return Effect.gen(function* showsCustomCategoryLanguages() {
      const play = yield* HtmlPlay.make(QuestionForm, {
        category: category.id,
      });

      yield* play.expect(languageButton("Română")).toExist();
      yield* play.expect(languageButton("English")).toExist();
      yield* play.expect(languageButton("Deutsch")).toExist();
      yield* play.expect(languageButton("Magyar")).toBeAbsent();
      yield* play
        .expect(HtmlLocator.role("button", { name: "Add language" }))
        .toExist();
    }).pipe(Effect.scoped, Effect.provide(categoriesLayer(store)));
  });

  it.effect(
    "shows a language a custom category reaches through its questions",
    () => {
      const store = createUserStore();
      const category = addCategory({ ro: "Diverse locale" }, store);

      return Effect.gen(function* showsQuestionLanguages() {
        yield* Effect.promise(
          async () =>
            await addCustomQuestion(
              {
                categoria: category.id,
                primaryLang: "en",
                correct: ["a"],
                q: { text: { en: "Question?" } },
                ans: {
                  a: { text: { en: "Yes" } },
                  b: { text: { en: "No" } },
                },
              },
              store
            )
        );

        const play = yield* HtmlPlay.make(QuestionForm, {
          category: category.id,
        });

        yield* play.expect(languageButton("Română")).toExist();
        yield* play.expect(languageButton("English")).toExist();
        yield* play.expect(languageButton("Deutsch")).toBeAbsent();
      }).pipe(Effect.scoped, Effect.provide(categoriesLayer(store)));
    }
  );

  it.effect("edits a built-in question in place", () => {
    const store = createUserStore();

    return Effect.gen(function* editsBuiltIn() {
      yield* Effect.promise(
        async () =>
          await Promise.all(
            LANGUAGES.map(async (language) => await loadCorpus(language))
          )
      );

      const play = yield* HtmlPlay.make(QuestionForm, {
        category: "a",
        questionId: "a-1066",
      });

      yield* play.expect(updateButton()).toExist();

      const loaded = play.root.model()?.question.text.ro ?? "";

      assert.isTrue(loaded.length > 0);

      yield* play.type(questionField(), "Edited built-in prompt");
      yield* play.click(updateButton());

      const edits = questionEditsSnapshot(store);

      assert.strictEqual(edits.length, 1);
      assert.strictEqual(edits[0]?.id, "a-1066");
      assert.strictEqual(
        edits[0]?.content.ro?.q.text,
        "Edited built-in prompt"
      );
      assert.deepStrictEqual(customQuestionsSnapshot(store), []);
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });

  it.effect("loads a stored edit when editing a built-in question", () => {
    const store = createUserStore();

    return Effect.gen(function* loadsStoredEdit() {
      yield* Effect.promise(
        async () =>
          await saveQuestionEdit(
            {
              id: "a-1066",
              categoria: "a",
              primaryLang: "ro",
              correct: ["a"],
              q: { text: { ro: "Stored edit" } },
              ans: {
                a: { text: { ro: "Right" } },
                b: { text: { ro: "Wrong" } },
              },
            },
            store
          )
      );

      const play = yield* HtmlPlay.make(QuestionForm, {
        category: "a",
        questionId: "a-1066",
      });

      yield* play.expect(questionField()).toHaveValue("Stored edit");
      assert.isTrue(play.root.model()?.editingBuiltIn ?? false);
    }).pipe(Effect.scoped, Effect.provide(formLayer(store)));
  });
});
