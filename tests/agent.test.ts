import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "./db";
import type { Card } from "@/lib/cards";
import { MAX_TOOL_ROUNDS, runAgent } from "@/server/agent/loop";
import type { ToolContext } from "@/server/agent/tools";
import { readCompletion, type Complete, type Completion } from "@/server/sarvam/chat";
import { recentEntries } from "@/server/transactions";

const call = (name: string, args: unknown): Completion => ({
  content: "",
  toolCalls: [
    {
      id: randomUUID(),
      type: "function",
      function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) },
    },
  ],
});
const say = (content: string): Completion => ({ content, toolCalls: [] });

/** Plays back fixed model turns and records what the model was shown. */
function script(...turns: Completion[]) {
  const requests: Parameters<Complete>[0][] = [];
  const complete: Complete = async (request) => {
    requests.push(structuredClone(request));
    return turns[Math.min(requests.length - 1, turns.length - 1)];
  };
  return { complete, requests, lastToolResult: () => requests.at(-1)!.messages.at(-1)!.content! };
}

let user: string;
let cards: Card[];
let context: ToolContext;

beforeEach(async () => {
  user = await createUser();
  cards = [];
  context = {
    userId: user,
    batchId: randomUUID(),
    entryMethod: "voice",
    today: "2026-12-25",
    saved: new Set(),
    onCard: (card) => cards.push(card),
  };
});
afterAll(deleteUsers);

const run = (complete: Complete) =>
  runAgent({ complete, messages: [], context, onText: () => {}, onTextReset: () => {} });

const lunchAndPetrol = {
  entries: [
    { kind: "expense", amount: "450", category: "food", source: { method: "upi" } },
    { kind: "expense", amount: "2,000", category: "fuel", source: { method: "cash" } },
  ],
};

describe("agent loop", () => {
  it("saves entries, shows one card and replies", async () => {
    const model = script(call("add_transactions", lunchAndPetrol), say("Saved both."));
    expect(await run(model.complete)).toBe("Saved both.");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ type: "entries", title: "added" });
    expect(await recentEntries(user)).toHaveLength(2);
  });

  it("does not save the same entries twice when the model repeats the call", async () => {
    const add = call("add_transactions", lunchAndPetrol);
    await run(script(add, add, say("Done.")).complete);
    expect(await recentEntries(user)).toHaveLength(2);
    expect(cards).toHaveLength(1);
  });

  it("gives the model an error it can fix, and saves nothing until it does", async () => {
    const bad = script(
      call("add_transactions", { entries: [{ kind: "expense", amount: "a lot" }] }),
      say("How much was it?"),
    );
    await run(bad.complete);
    expect(bad.lastToolResult()).toMatch(/error.*Amount/);
    expect(await recentEntries(user)).toEqual([]);
    expect(cards).toEqual([]);
  });

  it("survives broken JSON, unknown tools and bad fields", async () => {
    for (const turn of [
      call("add_transactions", "{oops"),
      call("constructor", {}),
      call("add_transactions", { entries: [{ kind: "loan", amount: "5" }] }),
    ]) {
      const model = script(turn, say("ok"));
      await run(model.complete);
      expect(model.lastToolResult()).toMatch(/"error"/);
    }
    expect(await recentEntries(user)).toEqual([]);
  });

  it("ignores a user id supplied by the model", async () => {
    const other = await createUser();
    await run(
      script(call("add_transactions", { ...lunchAndPetrol, userId: other }), say("ok")).complete,
    );
    expect(await recentEntries(other)).toEqual([]);
    expect(await recentEntries(user)).toHaveLength(2);
  });

  it("asks once more when the model says nothing, then gives up", async () => {
    const once = script(say(" "), say("Hello"));
    expect(await run(once.complete)).toBe("Hello");
    const never = script(say(""));
    expect(await run(never.complete)).toBe("");
    expect(never.requests).toHaveLength(2);
  });

  it("stops offering tools after the round limit", async () => {
    const model = script(call("list_recent_entries", {}));
    await run(model.complete);
    expect(model.requests).toHaveLength(MAX_TOOL_ROUNDS + 1);
    expect(model.requests.at(-1)!.toolChoice).toBe("none");
  });

  it("says when there is no spending instead of showing an empty chart", async () => {
    const model = script(call("query_spending", { period: "this_month" }), say("Nothing yet."));
    await run(model.complete);
    expect(model.lastToolResult()).toMatch(/no spending recorded/);
    expect(cards).toEqual([]);
  });
});

describe("reading the Sarvam stream", () => {
  const stream = (chunks: string[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        chunks.forEach((c) => controller.enqueue(new TextEncoder().encode(c)));
        controller.close();
      },
    });
  const event = (delta: unknown, finish_reason: string | null = null) =>
    `data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\n\n`;

  it("joins text and tool calls split at any byte", async () => {
    const whole =
      event({ content: "சே" }) +
      event({ tool_calls: [{ index: 0, id: "a", function: { name: "undo_last", arguments: "" } }] }) +
      event({ tool_calls: [{ index: 0, function: { arguments: '{"x"' } }] }) +
      event({ tool_calls: [{ index: 0, function: { arguments: ":1}" } }] }, "tool_calls") +
      `data: {"choices":[],"usage":{}}\n\ndata: [DONE]\n\n`;
    const bytes = new TextEncoder().encode(whole);
    const oneByOne = new ReadableStream<Uint8Array>({
      start(controller) {
        bytes.forEach((b) => controller.enqueue(new Uint8Array([b])));
        controller.close();
      },
    });
    let text = "";
    const result = await readCompletion(oneByOne, (d) => (text += d));
    expect(text).toBe("சே");
    expect(result.toolCalls).toEqual([
      { id: "a", type: "function", function: { name: "undo_last", arguments: '{"x":1}' } },
    ]);
  });

  it("treats a stream that stops early as a failure", async () => {
    await expect(readCompletion(stream([event({ content: "Sav" })]), () => {})).rejects.toThrow(
      /cut off/,
    );
  });
});
