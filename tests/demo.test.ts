import { readdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createUser, deleteUsers } from "./db";
import { getDb } from "@/db";
import { runTool, TOOL_SPECS, type ToolContext } from "@/server/agent/tools";
import { seedDemo } from "@/server/demo";
import { getOverview } from "@/server/overview";
import { recentEntries } from "@/server/transactions";
import { loadTaxSkill, TAX_SKILLS } from "@/tax/skills";

const relatives: string[] = [];
afterAll(async () => {
  for (const id of relatives) await getDb().execute(sql`delete from auth.users where id = ${id}`);
  await deleteUsers();
});
const context = (userId: string): ToolContext => ({
  userId, batchId: randomUUID(), entryMethod: "text", today: "2026-12-25", onCard: () => {}, saved: new Set(),
});

it("fills every page for a guest, once", async () => {
  const user = await createUser();
  await seedDemo(user);
  await seedDemo(user);
  const members = await getDb().execute(
    sql`select user_id from family_members where family_id = (select family_id from family_members where user_id = ${user}) and user_id <> ${user}`,
  );
  relatives.push(...members.map((m) => m.user_id as string));
  expect(relatives).toHaveLength(1);
  const o = await getOverview(user);
  expect(o.expense.months.every((m) => m.amount !== "₹0")).toBe(true);
  expect(o.portfolio.mix).toHaveLength(4);
  expect(o.family!.members).toHaveLength(2);
  expect(o.tax!.better).toBe("new");
});

it("undoes the latest message, whether it was an investment or an entry", async () => {
  const user = await createUser();
  const ctx = context(user);
  await runTool("add_transactions", JSON.stringify({ entries: [{ kind: "expense", amount: "100" }] }), ctx);
  const second = context(user);
  await runTool("add_holdings", JSON.stringify({ holdings: [{ type: "equity", name: "Demo", units: "1", price: "10" }] }), second);
  expect(JSON.parse(await runTool("undo_last", "{}", context(user)))).toEqual({ removed: [], investments_removed: 1 });
  expect(await recentEntries(user)).toHaveLength(1);
  expect(JSON.parse(await runTool("undo_last", "{}", context(user))).removed).toHaveLength(1);
});

it("tells the model what an incomplete investment still needs", async () => {
  const user = await createUser();
  const result = await runTool("add_holdings", JSON.stringify({ holdings: [{ type: "fd", name: "Demo", amount: "1 lakh" }] }), context(user));
  expect(JSON.parse(result).error).toMatch(/interest rate/);
});

it("never lets the model name a user", () => {
  expect(JSON.stringify(TOOL_SPECS)).not.toMatch(/user_?id/i);
});

it("keeps the tax skill index, files and engine figures in step", async () => {
  const folders = readdirSync("src/tax/skills", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  expect(folders.sort()).toEqual(TAX_SKILLS.map((s) => s.name).sort());
  for (const name of folders) {
    const text = await loadTaxSkill(name);
    expect(text.split("\n").length).toBeLessThan(150);
    for (const heading of ["Use when", "Needs", "Rule", "Call", "Example", "Common mistakes", "Sources"]) {
      expect(text).toContain(`## ${heading}`);
    }
    for (const [, tool] of text.matchAll(/`((?:compute|get|load|query)_[a-z_]+)`/g)) {
      expect(TOOL_SPECS.map((t) => t.function.name)).toContain(tool);
    }
  }
  expect(readFileSync("src/server/agent/prompt.ts", "utf8")).not.toMatch(/80C\b/);
});
