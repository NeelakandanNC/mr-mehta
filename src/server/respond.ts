import "server-only";
import { SarvamError } from "./sarvam/client";
import { InputError } from "./transactions";

export const problem = (error: string, status: number, extra: object = {}) =>
  Response.json({ error, ...extra }, { status });

/** Turns an expected failure into a message for the user. Anything else is a bug and is thrown. */
export function failed(error: unknown): Response {
  if (error instanceof InputError) return problem(error.message, 422);
  if (error instanceof SarvamError) return problem(error.message, 502);
  throw error;
}
