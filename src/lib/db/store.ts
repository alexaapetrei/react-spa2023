import { createMergeableStore } from "tinybase";
import type { MergeableStore } from "tinybase";

import {
  USER_SCHEMA_VERSION,
  userTablesSchema,
  userValuesSchema,
} from "./schema.ts";

export const createUserStore = (): MergeableStore => {
  const store = createMergeableStore();
  store.setTablesSchema(userTablesSchema);
  store.setValuesSchema(userValuesSchema);
  store.setValue("schemaVersion", USER_SCHEMA_VERSION);
  return store;
};

let user: MergeableStore | undefined;

export const userStore = (): MergeableStore => (user ??= createUserStore());
