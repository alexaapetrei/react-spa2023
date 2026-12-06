const MAX_DIMENSION = 1024;
const MIN_DIMENSION = 256;
const MAX_BYTES = 1_000_000;
const QUALITY_STEPS = [0.85, 0.75, 0.65, 0.55, 0.45];

const canvasOf = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

const encode = async (
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> => {
  const { promise, resolve } = Promise.withResolvers<Blob | null>();
  canvas.toBlob(resolve, type, quality);
  return await promise;
};

const decode = async (
  file: File
): Promise<ImageBitmap | HTMLImageElement | null> => {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      return null;
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
};

const sizeOf = (
  source: ImageBitmap | HTMLImageElement
): { width: number; height: number } =>
  source instanceof HTMLImageElement
    ? {
        width: source.naturalWidth || source.width,
        height: source.naturalHeight || source.height,
      }
    : { width: source.width, height: source.height };

export const optimizeImage = async (file: File): Promise<Blob> => {
  if (
    (file.type === "image/gif" || file.type === "image/svg+xml") &&
    file.size <= MAX_BYTES
  ) {
    return file;
  }

  const source = await decode(file);
  if (source === null) {
    return file;
  }

  try {
    const { width: sourceWidth, height: sourceHeight } = sizeOf(source);
    if (sourceWidth === 0 || sourceHeight === 0) {
      return file;
    }
    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(sourceWidth, sourceHeight)
    );
    let width = Math.max(1, Math.round(sourceWidth * scale));
    let height = Math.max(1, Math.round(sourceHeight * scale));
    let best: Blob | null = null;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const canvas = canvasOf(width, height);
      const context = canvas.getContext("2d");
      if (context === null) {
        return best ?? file;
      }
      context.drawImage(source, 0, 0, width, height);

      for (const quality of QUALITY_STEPS) {
        // Each step depends on the previous size, so they must run in order.
        // eslint-disable-next-line no-await-in-loop
        const blob = await encode(canvas, "image/webp", quality);
        if (blob === null) {
          continue;
        }
        if (best === null || blob.size < best.size) {
          best = blob;
        }
        if (blob.size <= MAX_BYTES) {
          return blob;
        }
      }

      if (Math.max(width, height) <= MIN_DIMENSION) {
        break;
      }
      width = Math.max(1, Math.round(width * 0.8));
      height = Math.max(1, Math.round(height * 0.8));
    }

    return best ?? file;
  } finally {
    if (!(source instanceof HTMLImageElement)) {
      source.close();
    }
  }
};
