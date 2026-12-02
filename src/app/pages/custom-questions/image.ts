const MAX_IMAGE_WIDTH = 1024;
const MAX_UNOPTIMIZED_BYTES = 256_000;

export const optimizeImage = async (file: File): Promise<Blob> => {
  if (typeof createImageBitmap !== "function") {
    return file;
  }
  if (file.type === "image/gif" || file.type === "image/svg+xml") {
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width);
    if (scale === 1 && file.size <= MAX_UNOPTIMIZED_BYTES) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      return file;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const { promise, resolve } = Promise.withResolvers<Blob | null>();
    canvas.toBlob(resolve, "image/webp", 0.82);
    const optimized = await promise;
    return optimized ?? file;
  } finally {
    bitmap.close();
  }
};
