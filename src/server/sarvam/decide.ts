import "server-only";
import { sarvamFetch } from "./client";

export type Question =
  | { type: "noul"; instructions: string }
  | { type: "choice"; instructions: string; criteria: Record<string, string> };

export type Answer =
  | { type: "noul"; noul: number }
  | { type: "choice"; choice: string; probabilities: Record<string, number> };

/** Asks Sarvam Prism typed questions about one input. Every answer comes with a probability. */
export async function decide(
  state: unknown,
  questions: Record<string, Question>,
): Promise<Record<string, Answer>> {
  const response = await sarvamFetch("/v2/systemone", () => ({
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "sarvam-prism", state, questions }),
  }));
  return ((await response.json()) as { answers: Record<string, Answer> }).answers;
}
