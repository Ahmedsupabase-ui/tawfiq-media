// Only recompress a still JPEG on explicit request. Never replace an existing asset.
export async function optimizePhoto(file: File): Promise<File> {
  if (file.type !== "image/jpeg" || !("createImageBitmap" in window)) return file;
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const ratio = Math.min(1, 1440 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
      if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.jpe?g$/i, "") + ".webp", {
        type: blob.type,
        lastModified: file.lastModified,
      });
    } finally {
      image.close();
    }
  } catch {
    return file;
  }
}
