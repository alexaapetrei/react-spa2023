import "fake-indexeddb/auto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { Effect } from "effect";
import { unzipSync } from "fflate";

import { createUserData } from "../src/app/services/user-data.ts";
import { addCategory } from "../src/lib/db/category-write.ts";
import { addCustomQuestion } from "../src/lib/db/custom-questions.ts";
import { saveQuestionEdit } from "../src/lib/db/question-edits.ts";
import { createUserStore } from "../src/lib/db/store.ts";

const FIXTURE_CATEGORY = "01fixturecategory0000000000";

const image = new Blob(
  [await readFile(path.join(process.cwd(), "public/img/a/1066.jpg"))],
  { type: "image/jpeg" }
);

const urlOf = (input: RequestInfo | URL): string => {
  if (typeof input === "string") {
    return input;
  }
  if ("url" in input) {
    return input.url;
  }
  return input.href;
};

globalThis.fetch = async (input) => {
  const url = urlOf(input);
  const file = path.join(process.cwd(), "public", url.replace(/^\//u, ""));
  const bytes = await readFile(file);
  return new Response(bytes, {
    headers: { "content-type": "image/jpeg" },
  });
};

const store = createUserStore();
addCategory({ ro: "Fixture" }, store, {
  id: FIXTURE_CATEGORY,
  now: 1,
});
await addCustomQuestion(
  {
    categoria: FIXTURE_CATEGORY,
    primaryLang: "ro",
    correct: ["a"],
    q: { text: { ro: "Fixture question" }, image },
    ans: {
      a: { text: { ro: "A" }, image },
      b: { text: { ro: "B" } },
    },
  },
  store
);
await saveQuestionEdit(
  {
    id: "b-1",
    categoria: "b",
    primaryLang: "ro",
    correct: ["a"],
    q: { text: { ro: "Fixture edit" } },
    ans: {
      a: { text: { ro: "A" } },
      b: { text: { ro: "B" } },
    },
  },
  store
);

const service = createUserData(store);
const started = performance.now();
const blob = await Effect.runPromise(service.exportSet());
const exportMs = Math.round(performance.now() - started);
const bytes = new Uint8Array(await blob.arrayBuffer());
const output = path.join("/tmp/opencode", "baseline.zip");
await writeFile(output, bytes);
const files = unzipSync(bytes);
const images = Object.keys(files).filter((name) => name.startsWith("images/"));
const json = files["set.json"];
console.log(
  JSON.stringify(
    {
      output,
      zipBytes: bytes.length,
      jsonBytes: json?.length ?? 0,
      entries: Object.keys(files).length,
      exportMs,
      images: images.length,
      imageBytes: images.reduce(
        (total, name) => total + (files[name]?.length ?? 0),
        0
      ),
    },
    null,
    2
  )
);
