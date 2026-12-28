/** For what a connected app returns. Long numbers stay, because an order is looked up by its number. */
export const redactPan = (text: string) =>
  text.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, (pan) => `••••${pan.slice(-4)}`);

/**
 * Masks long digit runs (card, account, Aadhaar) and PANs so they are never
 * stored. Only the last 4 characters stay, as a label.
 */
export function redact(text: string): string {
  return redactPan(text).replace(/\d(?:[ -]?\d){10,}/g, (run) => `••••${run.replace(/\D/g, "").slice(-4)}`);
}
