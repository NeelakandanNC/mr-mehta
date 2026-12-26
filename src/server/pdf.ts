import "server-only";
import { EncryptedPDFError, PDFDocument } from "@cantoo/pdf-lib";
import { InputError } from "./transactions";

export const MAX_PAGES = 30;

/** The PDF needs a password, or the one given was wrong. */
export class PasswordError extends Error {}

/** Checks the page count and removes a password, all in memory. The password is never kept. */
export async function openPdf(bytes: Uint8Array, password?: string): Promise<Uint8Array> {
  let pdf: PDFDocument;
  try {
    pdf = await PDFDocument.load(bytes, password ? { password } : {});
  } catch (error) {
    if (error instanceof EncryptedPDFError) throw new PasswordError("This PDF is locked. Enter its password.");
    if (password) throw new PasswordError("That password didn't open it. Try again.");
    throw new InputError("That PDF could not be opened. It may be damaged.");
  }
  if (pdf.getPageCount() > MAX_PAGES) {
    throw new InputError(`This PDF has ${pdf.getPageCount()} pages. Upload up to ${MAX_PAGES} at a time.`);
  }
  if (!password) return bytes;
  const open = await PDFDocument.create();
  (await open.copyPages(pdf, pdf.getPageIndices())).forEach((page) => open.addPage(page));
  return open.save();
}
