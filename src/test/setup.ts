import "fake-indexeddb/auto";
import { afterEach, beforeEach } from "vite-plus/test";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "vibrate");
});
