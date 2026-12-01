import { createStore } from "tinybase";
import type { Store } from "tinybase";

import {
  USER_SCHEMA_VERSION,
  corpusTablesSchema,
  userTablesSchema,
  userValuesSchema,
} from "./schema.ts";

const DATASET_VERSION_DEFAULT = 0;

export const createCorpusStore = (): Store => {
  const store = createStore();
  store.setTablesSchema(corpusTablesSchema);
  return store;
};

export const createUserStore = (): Store => {
  const store = createStore();
  store.setTablesSchema(userTablesSchema);
  store.setValuesSchema(userValuesSchema);
  store.setValue("schemaVersion", USER_SCHEMA_VERSION);
  store.setValue("datasetVersion", DATASET_VERSION_DEFAULT);
  return store;
};

let corpus: Store | undefined;
let user: Store | undefined;

export const corpusStore = (): Store => (corpus ??= createCorpusStore());

export const userStore = (): Store => (user ??= createUserStore());
