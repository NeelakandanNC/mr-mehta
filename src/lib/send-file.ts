import type { ReviewView } from "./cards";

const LONGEST_SIDE = 2000;

/** Phone photos are larger than the server accepts, and more detail than reading needs. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "white"; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error())), "image/jpeg", 0.88),
  );
}

export type FileResult = { review: ReviewView } | { error: string; needsPassword?: boolean };

/** Sends a file to be read. Failures come back as a message to show. */
export async function sendFile(file: File, password?: string): Promise<FileResult> {
  const form = new FormData();
  try {
    form.append("file", file.type.startsWith("image/") ? await shrink(file) : file);
  } catch {
    return { error: "That picture could not be opened. Try a JPG or PNG." };
  }
  if (password) form.append("password", password);
  const response = await fetch("/api/imports", { method: "POST", body: form }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (response?.ok && result?.review) return result;
  if (response?.status === 413) return { error: result?.error ?? "That file is over 4 MB. Try fewer pages." };
  return { error: result?.error ?? "The file didn't go through. Try again.", needsPassword: result?.needsPassword };
}
