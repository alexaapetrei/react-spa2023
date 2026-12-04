import { describe, expect, it } from "vite-plus/test";

import {
  questionEditsSnapshot,
  removeQuestionEdit,
  saveQuestionEdit,
} from "@/lib/db/question-edits";
import { createUserStore } from "@/lib/db/store";
import type { CustomQuestionDraft } from "@/lib/db/types";

const draft = (
  overrides: Partial<CustomQuestionDraft> = {}
): CustomQuestionDraft => ({
  id: "a-1",
  categoria: "a",
  primaryLang: "ro",
  correct: ["a"],
  q: { text: { ro: "Edited question" } },
  ans: {
    a: { text: { ro: "Right" } },
    b: { text: { ro: "Wrong" } },
  },
  ...overrides,
});

describe(saveQuestionEdit, () => {
  it("stores an edit under the built-in question id", async () => {
    const store = createUserStore();

    await saveQuestionEdit(draft(), store);

    const edits = questionEditsSnapshot(store);

    expect(edits.map((edit) => edit.id)).toStrictEqual(["a-1"]);
    expect(edits[0]?.content.ro?.q.text).toBe("Edited question");
  });

  it("replaces the previous edit instead of adding another", async () => {
    const store = createUserStore();

    await saveQuestionEdit(draft(), store);
    await saveQuestionEdit(
      draft({ q: { text: { ro: "Edited again" } } }),
      store
    );

    const edits = questionEditsSnapshot(store);

    expect(edits).toHaveLength(1);
    expect(edits[0]?.content.ro?.q.text).toBe("Edited again");
  });

  it("stores every complete translation", async () => {
    const store = createUserStore();

    await saveQuestionEdit(
      draft({
        q: { text: { ro: "Întrebare", en: "Question" } },
        ans: {
          a: { text: { ro: "Drept", en: "Right" } },
          b: { text: { ro: "Greșit", en: "Wrong" } },
        },
      }),
      store
    );

    const [edit] = questionEditsSnapshot(store);

    expect(Object.keys(edit?.content ?? {}).toSorted()).toStrictEqual([
      "en",
      "ro",
    ]);
  });

  it("requires the id of the built-in question", async () => {
    const store = createUserStore();

    await expect(
      saveQuestionEdit(
        {
          categoria: "a",
          primaryLang: "ro",
          correct: ["a"],
          q: { text: { ro: "Edited question" } },
          ans: {
            a: { text: { ro: "Right" } },
            b: { text: { ro: "Wrong" } },
          },
        },
        store
      )
    ).rejects.toThrow(/id/u);
    expect(questionEditsSnapshot(store)).toStrictEqual([]);
  });
});

describe(removeQuestionEdit, () => {
  it("restores the built-in question", async () => {
    const store = createUserStore();
    await saveQuestionEdit(draft(), store);

    removeQuestionEdit("a-1", store);

    expect(questionEditsSnapshot(store)).toStrictEqual([]);
  });
});
