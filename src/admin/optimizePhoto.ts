// Keep animations, transparent pixels and the original whenever re-encoding is not beneficial.
export async function optimizePhoto(file: File): Promise<File> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !("createImageBitmap" in window))
    return file;
  if (file.type !== "image/jpeg") {
    const head = new TextDecoder("latin1").decode(await file.slice(0, 65536).arrayBuffer());
    if (file.type === "image/png" ? head.includes("acTL") || !head.includes("IDAT") : head.includes("ANIM"))
      return file;
  }
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const ratio = Math.min(1, 1600 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.78));
      if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", {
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
