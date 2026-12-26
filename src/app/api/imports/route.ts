import { getUser, unauthorized } from "@/server/auth";
import { reviewDocument } from "@/server/imports";
import { openPdf, PasswordError } from "@/server/pdf";
import { failed, problem } from "@/server/respond";
import { readPdf, readPhoto } from "@/server/sarvam/documents";
import { overLimit } from "@/server/usage";

export const maxDuration = 200;

/** Vercel accepts bodies up to 4.5 MB. */
const MAX_BYTES = 4 * 1024 * 1024;

const startsWith = (bytes: Uint8Array, ...signature: number[]) => signature.every((b, i) => bytes[i] === b);

/** Reads a statement, receipt or screenshot and returns rows to check. Nothing is saved here. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const password = form?.get("password");
  if (!(file instanceof Blob) || file.size === 0) return problem("Choose a file first.", 400);
  if (file.size > MAX_BYTES) return problem("That file is over 4 MB. Try fewer pages.", 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Trust the content, not the name.
  const photo = startsWith(bytes, 0xff, 0xd8, 0xff) ? "image/jpeg" : startsWith(bytes, 0x89, 0x50, 0x4e, 0x47) ? "image/png" : null;
  const isPdf = startsWith(bytes, 0x25, 0x50, 0x44, 0x46);
  if (!photo && !isPdf) return problem("Upload a PDF, JPG or PNG.", 415);

  try {
    // Open it first, so a wrong password does not count towards the limit.
    const pdf = isPdf ? await openPdf(bytes, typeof password === "string" && password ? password : undefined) : null;
    const limit = await overLimit(user.id, "file");
    if (limit) return problem(limit, 429);
    const document = pdf ? await readPdf(pdf) : await readPhoto(bytes, photo!);
    return Response.json({ review: await reviewDocument(user.id, document) });
  } catch (error) {
    if (error instanceof PasswordError) return problem(error.message, 422, { needsPassword: true });
    return failed(error);
  }
}
