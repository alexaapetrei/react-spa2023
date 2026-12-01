import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

import { mediaStore } from "../lib/db/media.ts";
import type { MediaId } from "../lib/db/types.ts";
import { useMediaUrl } from "./use-media-url.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const PNG_A =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const PNG_B =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const decode = (value: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.codePointAt(index) ?? 0;
  }
  return bytes;
};

const pngBlob = (value: string): Blob =>
  new Blob([decode(value)], { type: "image/png" });

const createObjectURL = vi.fn<() => string>();
const revokeObjectURL = vi.fn<(url: string) => void>();

let sequence = 0;

const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

const installObjectUrls = (): void => {
  sequence = 0;
  createObjectURL.mockReset();
  revokeObjectURL.mockReset();
  createObjectURL.mockImplementation(() => {
    sequence += 1;
    return `blob:test-${sequence}`;
  });
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revokeObjectURL,
    configurable: true,
    writable: true,
  });
};

const restoreObjectUrls = (): void => {
  if (originalCreate === undefined) {
    Reflect.deleteProperty(URL, "createObjectURL");
  } else {
    Object.defineProperty(URL, "createObjectURL", originalCreate);
  }
  if (originalRevoke === undefined) {
    Reflect.deleteProperty(URL, "revokeObjectURL");
  } else {
    Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
  }
};

const Image = ({ id }: { id: MediaId | null }) => {
  const url = useMediaUrl(id);
  return <span>{url ?? ""}</span>;
};

const mounted: { root: Root; container: HTMLDivElement }[] = [];

const mount = (id: MediaId | null) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mounted.push({ root, container });
  act(() => {
    root.render(<Image id={id} />);
  });
  const unmount = (): void => {
    act(() => {
      root.unmount();
    });
    container.remove();
    const index = mounted.findIndex((entry) => entry.root === root);
    if (index !== -1) {
      mounted.splice(index, 1);
    }
  };
  return { root, container, unmount };
};

const settle = async (): Promise<void> => {
  await act(async () => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    setTimeout(resolve, 5);
    await promise;
  });
};

const readUrl = (container: HTMLElement): string => container.textContent ?? "";

const waitForUrl = async (
  container: HTMLElement,
  previous?: string,
  attempt = 0
): Promise<string> => {
  const current = readUrl(container);
  if ((current.length > 0 && current !== previous) || attempt >= 50) {
    return current;
  }
  await settle();
  return await waitForUrl(container, previous, attempt + 1);
};

describe(useMediaUrl, () => {
  beforeEach(installObjectUrls);

  afterEach(() => {
    while (mounted.length > 0) {
      const entry = mounted.pop();
      if (entry === undefined) {
        break;
      }
      act(() => {
        entry.root.unmount();
      });
      entry.container.remove();
    }
    restoreObjectUrls();
    vi.restoreAllMocks();
  });

  it("returns undefined for a null id", async () => {
    const view = mount(null);
    await settle();

    expect({
      url: readUrl(view.container),
      created: createObjectURL.mock.calls.length,
    }).toStrictEqual({
      url: "",
      created: 0,
    });

    view.unmount();
  });

  it("revokes the object URL on unmount", async () => {
    const id = await mediaStore.put(pngBlob(PNG_A));
    const view = mount(id);
    const url = await waitForUrl(view.container);

    expect({
      prefix: url.startsWith("blob:test-"),
      revoked: revokeObjectURL.mock.calls.length,
    }).toStrictEqual({ prefix: true, revoked: 0 });

    view.unmount();

    expect(revokeObjectURL.mock.calls).toStrictEqual([[url]]);
  });

  it("reuses a live object URL for a repeat id", async () => {
    const id = await mediaStore.put(pngBlob(PNG_A));
    const first = mount(id);
    const second = mount(id);
    const firstUrl = await waitForUrl(first.container);
    const secondUrl = await waitForUrl(second.container);

    expect({
      created: createObjectURL.mock.calls.length,
      shared: firstUrl === secondUrl,
    }).toStrictEqual({ created: 1, shared: true });

    first.unmount();

    expect(revokeObjectURL).toHaveBeenCalledTimes(0);

    second.unmount();

    expect(revokeObjectURL.mock.calls).toStrictEqual([[firstUrl]]);
  });

  it("revokes the previous object URL when the id changes", async () => {
    const firstId = await mediaStore.put(pngBlob(PNG_A));
    const secondId = await mediaStore.put(pngBlob(PNG_B));
    const view = mount(firstId);
    const firstUrl = await waitForUrl(view.container);

    act(() => {
      view.root.render(<Image id={secondId} />);
    });
    const secondUrl = await waitForUrl(view.container, firstUrl);

    expect({
      changed: secondUrl !== firstUrl,
      revoked: revokeObjectURL.mock.calls,
    }).toStrictEqual({
      changed: true,
      revoked: [[firstUrl]],
    });

    view.unmount();

    expect(revokeObjectURL.mock.calls).toStrictEqual([[firstUrl], [secondUrl]]);
  });
});
