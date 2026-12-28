import "server-only";
import { sarvamFetch, SarvamError } from "./client";

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };

export type ToolSpec = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type CompletionRequest = {
  messages: ChatMessage[];
  tools: ToolSpec[];
  toolChoice: "auto" | "none";
  sessionId?: string;
};

export type Completion = { content: string; toolCalls: ToolCall[] };

/** One model turn. Text is passed to `onText` as it arrives. */
export type Complete = (
  request: CompletionRequest,
  onText: (delta: string) => void,
) => Promise<Completion>;

type Delta = {
  content?: string | null;
  tool_calls?: {
    index?: number;
    id?: string;
    function?: { name?: string; arguments?: string };
  }[];
};

/** Reads an OpenAI-style event stream into one completed turn. */
export async function readCompletion(
  stream: ReadableStream<Uint8Array>,
  onText: (delta: string) => void,
): Promise<Completion> {
  const reader = stream.pipeThrough(new TextDecoderStream() as never).getReader() as
    ReadableStreamDefaultReader<string>;
  const calls: ToolCall[] = [];
  let content = "";
  let buffer = "";
  let finished = false;

  const handle = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (data === "[DONE]") {
      finished = true;
      return;
    }
    const event = JSON.parse(data) as {
      error?: unknown;
      choices?: { delta?: Delta; finish_reason?: string | null }[];
    };
    if (event.error) throw new SarvamError("Sarvam stopped partway through. Try again.", 502);
    const choice = event.choices?.[0]; // the usage event has no choices
    if (choice?.finish_reason) finished = true;
    if (choice?.delta?.content) {
      content += choice.delta.content;
      onText(choice.delta.content);
    }
    for (const part of choice?.delta?.tool_calls ?? []) {
      const index = part.index ?? calls.length;
      const call = (calls[index] ??= {
        id: "",
        type: "function",
        function: { name: "", arguments: "" },
      });
      if (part.id) call.id = part.id;
      if (part.function?.name) call.function.name += part.function.name;
      if (part.function?.arguments) call.function.arguments += part.function.arguments;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += value;
    const lines = buffer.split(/\r?\n/);
    buffer = done ? "" : lines.pop()!;
    for (const line of lines) handle(line);
    if (done) break;
  }
  if (!finished) throw new SarvamError("The reply was cut off. Try again.", 502);
  return { content, toolCalls: calls.filter(Boolean) };
}

export const complete: Complete = async (request, onText) => {
  const response = await sarvamFetch("/v2/chat/completions", () => ({
    headers: {
      "content-type": "application/json",
      ...(request.sessionId && { "x-session-affinity": request.sessionId }),
    },
    body: JSON.stringify({
      model: "sarvam-105b",
      messages: request.messages,
      ...(request.tools.length > 0 && { tools: request.tools, tool_choice: request.toolChoice }),
      temperature: 0.2,
      // Reasoning tokens count towards max_tokens, so leave room for both.
      reasoning_effort: "low",
      max_tokens: 4096,
      stream: true,
    }),
  }));
  return readCompletion(response.body!, onText);
};
