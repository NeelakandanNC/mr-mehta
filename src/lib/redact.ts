/**
 * Masks long digit runs (card, account, Aadhaar) and PANs so they are never
 * stored. Only the last 4 characters stay, as a label.
 */
export function redact(text: string): string {
  return text
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, (pan) => `••••${pan.slice(-4)}`)
    .replace(/\d(?:[ -]?\d){10,}/g, (run) => `••••${run.replace(/\D/g, "").slice(-4)}`);
}
