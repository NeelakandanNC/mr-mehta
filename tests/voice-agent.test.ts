import { afterEach, describe, expect, it, vi } from "vitest";
import { callAddress, callerId, callTranscript, findCall } from "@/server/voice-agent";

const mine = { interaction_id: "a", user_identifier: callerId("me"), original_transcript: [{ role: "agent", text: "Hello" }, { role: "user", text: " One percent " }, { role: "user", text: "" }] };

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const answer = (body: unknown, status = 200) => {
  vi.stubEnv("SARVAM_VOICE_AGENTS_KEY", "test-key");
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("calls", () => {
  it("shows a call only to the person who made it", () => {
    expect(findCall([mine], "me", "a")).toEqual([{ role: "agent", text: "Hello" }, { role: "user", text: "One percent" }]);
    expect(findCall([mine], "someone else", "a")).toBeNull();
    expect(findCall([mine], "me", "b")).toBeNull();
  });

  it("does not give away who the caller is", () => {
    expect(callerId("me")).toMatch(/^web-[0-9a-f]{32}$/);
    expect(callerId("me")).not.toBe(callerId("you"));
  });

  it("waits quietly until the write-up exists", async () => {
    answer({ items: [] });
    expect(await callTranscript("me", "a")).toBeNull();
  });

  it("hands out only the address, and only one on Sarvam", async () => {
    const fetch = answer({ url: "wss://apps.sarvam.ai/x?signed=1", reference_id: "r", api_key: "leak" });
    expect(await callAddress()).toEqual({ url: "wss://apps.sarvam.ai/x?signed=1", reference_id: "r" });
    expect(fetch.mock.calls[0][1].headers).toEqual({ "X-API-Key": "test-key" });
    for (const url of ["wss://evil.example/x", "https://apps.sarvam.ai/x", "wss://sarvam.ai.evil.example/x"]) {
      answer({ url });
      await expect(callAddress(), url).rejects.toThrow("not answering");
    }
    answer({ detail: "no" }, 401);
    await expect(callAddress()).rejects.toThrow("not answering");
  });
});
