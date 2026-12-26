import "server-only";
import type { ChatMessage, Complete } from "@/server/sarvam/chat";
import { runTool, TOOL_SPECS, type ToolContext } from "./tools";

export const MAX_TOOL_ROUNDS = 6;

export async function runAgent(input: {
  complete: Complete;
  messages: ChatMessage[];
  context: ToolContext;
  sessionId?: string;
  onText: (delta: string) => void;
  /** Text sent so far was only the model thinking aloud before using a tool. */
  onTextReset: () => void;
}): Promise<string> {
  const messages = [...input.messages];
  let askedAgain = false;

  for (let round = 0; ; round++) {
    const last = round === MAX_TOOL_ROUNDS;
    const { content, toolCalls } = await input.complete(
      {
        messages,
        tools: TOOL_SPECS,
        toolChoice: last ? "none" : "auto",
        sessionId: input.sessionId,
      },
      input.onText,
    );
    if (toolCalls.length === 0 || last) {
      if (content.trim() || last || askedAgain) return content.trim();
      // Now and then the model stops without saying anything. Asking again usually works.
      askedAgain = true;
      continue;
    }

    if (content) input.onTextReset();
    messages.push({ role: "assistant", content: content || null, tool_calls: toolCalls });
    // One at a time: a later call may depend on what an earlier one saved.
    for (const call of toolCalls) {
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: await runTool(call.function.name, call.function.arguments, input.context),
      });
    }
  }
}
