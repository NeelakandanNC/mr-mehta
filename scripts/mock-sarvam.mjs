/**
 * A stand-in for the Sarvam API, for working on the app without a key.
 * It matches a few fixed patterns and is NOT a language model.
 *
 *   npm run dev:mock
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";

const PORT = 8787;

function decide(messages) {
  const last = messages.at(-1);
  if (last.role === "tool") {
    const result = JSON.parse(last.content);
    if (result.error) return { text: `[mock] ${result.error}` };
    if (result.saved) return { text: `[mock] Saved ${result.saved.length === 1 ? "that" : "both"}.` };
    if (result.total) return { text: `[mock] ${result.period}: ${result.total}.` };
    if (result.removed) return { text: "[mock] Removed." };
    return { text: `[mock] ${result.status ?? "Done."}` };
  }
  const text = last.content.toLowerCase();
  if (/undo/.test(text)) return { tool: "undo_last", args: {} };
  if (/where|how much|எங்கே|कहाँ/.test(text)) {
    return { tool: "query_spending", args: { period: "this_month" } };
  }
  const entries = text.split(/\band\b|மற்றும்|और/).flatMap((part) => {
    const amount = /\d[\d,.]*\s*(lakh|k\b|hazaar)?/.exec(part)?.[0].trim();
    if (!amount) return [];
    const method = /upi/.test(part) ? "upi" : /cash|ரொக்க|नकद/.test(part) ? "cash" : undefined;
    const category = /petrol|பெட்ரோல்|पेट्रोल/.test(part)
      ? "fuel"
      : /lunch|food|சாப்பா|खाना/.test(part)
        ? "food"
        : "other";
    const note = { fuel: "Petrol", food: "Lunch" }[category];
    return [{ kind: "expense", amount, category, note, ...(method && { source: { method } }) }];
  });
  if (entries.length) return { tool: "add_transactions", args: { entries } };
  return { text: "[mock] Tell me what you spent, for example: 450 for lunch on UPI." };
}

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);

  if (req.url === "/speech-to-text") {
    res.setHeader("content-type", "application/json");
    const transcript = "மதிய சாப்பாடு 450 UPI மற்றும் பெட்ரோல் 2000 cash";
    return res.end(JSON.stringify({ transcript, language_code: "ta-IN" }));
  }
  if (req.url !== "/v2/chat/completions") return res.writeHead(404).end();

  const next = decide(JSON.parse(body.toString()).messages);
  const send = (delta, finish_reason = null) =>
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  res.setHeader("content-type", "text/event-stream");
  if (next.tool) {
    const fn = { name: next.tool, arguments: JSON.stringify(next.args) };
    send({ tool_calls: [{ index: 0, id: `call_${Date.now()}`, function: fn }] }, "tool_calls");
  } else {
    for (const word of next.text.split(/(?<= )/)) {
      send({ content: word });
      await new Promise((r) => setTimeout(r, 40));
    }
    send({}, "stop");
  }
  res.end("data: [DONE]\n\n");
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Mock Sarvam on http://127.0.0.1:${PORT}`);
  const app = spawn("next", ["dev"], {
    stdio: "inherit",
    env: { ...process.env, SARVAM_BASE_URL: `http://127.0.0.1:${PORT}`, SARVAM_API_KEY: "mock" },
  });
  app.on("exit", (code) => process.exit(code ?? 0));
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => app.kill(signal));
});
