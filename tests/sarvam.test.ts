import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sarvamFetch } from "@/server/sarvam/client";

const respond = (...statuses: number[]) => {
  const fetch = vi.fn(async () => new Response("{}", { status: statuses.shift() }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const post = () => sarvamFetch("/speech-to-text", () => ({ body: "x" }));

beforeEach(() => {
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("explains a missing key without calling Sarvam", async () => {
  vi.stubEnv("SARVAM_API_KEY", "");
  const fetch = respond(200);
  await expect(post()).rejects.toThrow(/Add SARVAM_API_KEY/);
  expect(fetch).not.toHaveBeenCalled();
});

it("retries a rate limit, then succeeds", async () => {
  const fetch = respond(429, 200);
  expect((await post()).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
  [402, /out of credits/],
  [403, /not accepted/],
])("does not retry a %i", async (status, message) => {
  const fetch = respond(status);
  await expect(post()).rejects.toThrow(message);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("only ever talks to api.sarvam.ai in production", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SARVAM_BASE_URL", "http://elsewhere.test");
  const fetch = respond(200);
  await post();
  expect(fetch).toHaveBeenCalledWith("https://api.sarvam.ai/speech-to-text", expect.anything());
});
