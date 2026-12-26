import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, deleteUsers } from "./db";
import { getDb } from "@/db";
import { dailyUsage } from "@/db/schema";
import type { ReviewRow } from "@/lib/cards";
import { getPortfolio } from "@/server/holdings";
import { printedAmount, reviewDocument, saveImport } from "@/server/imports";
import { openPdf, PasswordError } from "@/server/pdf";
import { decide, type Question } from "@/server/sarvam/decide";
import type { ReadDocument } from "@/server/sarvam/documents";
import { querySpending } from "@/server/spending";
import { addTransactions, recentEntries } from "@/server/transactions";
import { overLimit } from "@/server/usage";

vi.mock("@/server/sarvam/decide");

const TODAY = "2026-12-26";
let user: string;
beforeEach(async () => {
  user = await createUser();
});
afterAll(deleteUsers);

/** Answers like Prism, from a list of types in row order. */
function prism(types: string[], sure = 0.95, document = "bank_statement") {
  let next = 0;
  vi.mocked(decide).mockImplementation(async (_state, questions) =>
    Object.fromEntries(
      Object.entries(questions).map(([id, q]) => {
        const options = Object.keys((q as Extract<Question, { type: "choice" }>).criteria);
        const choice = id === "document" ? document : id.startsWith("type") ? types[next++] : "other";
        expect(options).toContain(choice);
        return [id, { type: "choice", choice, probabilities: { [choice]: sure } }];
      }),
    ),
  );
}

const line = (date: string, name: string, out: string, into = "", more = {}) => ({
  date, name, description: name, money_out: out, money_in: into, rate: "", matures_on: "", units: "", ...more,
});
const statement = (rows: ReadDocument["rows"], opening = "", closing = ""): ReadDocument => ({
  issuer: "Demo Bank", opening_balance: opening, closing_balance: closing, rows,
});
const month = () => querySpending(user, { period: "this_month" }, TODAY);

describe("amounts as statements print them", () => {
  it.each([
    ["85,000.00", 8_500_000n],
    ["₹1,240", 124_000n],
    ["Rs. 1,00,000.00", 10_000_000n],
    ["1,02,000.00 Cr", 10_200_000n], // credit, not crore
    ["500.00 Dr.", 50_000n],
    ["(500.00)", 50_000n],
    ["-486.00", 48_600n],
    ["500.00 (Dr)", 50_000n],
  ])("reads %s", (text, paise) => expect(printedAmount(text)).toBe(paise));
  it.each(["", "-", "0.00", "nil"])("treats %j as no amount", (text) => expect(printedAmount(text)).toBeNull());
});

describe("reviewing a file", () => {
  it("checks the balances and saves nothing", async () => {
    prism(["income", "expense", "card_bill"]);
    const doc = statement(
      [line("2026-12-01", "Salary", "", "85,000.00"), line("2026-12-03", "UPI Swiggy", "486.00"), line("2026-12-10", "Card bill", "12,450.00")],
      "1,00,000.00 Cr", "1,72,064.00 Cr",
    );
    const review = await reviewDocument(user, doc, TODAY);
    expect(review).toMatchObject({ moneyIn: "₹85,000", moneyOut: "₹12,936", balances: true, unread: 0 });
    expect(review.rows.map((r) => [r.type, r.method, r.include])).toEqual([
      ["income", "net_banking", true], ["expense", "upi", true], ["card_bill", "net_banking", true],
    ]);
    expect(await recentEntries(user)).toEqual([]);

    prism(["income"]);
    const short = await reviewDocument(user, statement([line("2026-12-01", "Salary", "", "85,000")], "1,00,000", "1,72,064"), TODAY);
    expect(short.balances).toBe(false);
  });

  it("flags what is already saved, unsure or undated", async () => {
    await addTransactions({
      userId: user, batchId: randomUUID(), entryMethod: "text", today: TODAY,
      entries: [{ kind: "expense", amount: "486", date: "2026-12-04", category: "food" }],
    });
    prism(["expense", "expense", "expense"], 0.6);
    const { rows, unread } = await reviewDocument(
      user, statement([line("2026-12-03", "Swiggy", "486.00"), line("2026-12-20", "Shop", "90"), line("soon", "Stall", "40"), line("2026-12-20", "Total", "")]), TODAY,
    );
    expect(rows.map((r) => r.include)).toEqual([false, true, true]);
    expect(rows[0].note).toMatch(/already saved/);
    expect(rows[1].note).toMatch(/Not sure/);
    expect(rows[2]).toMatchObject({ date: TODAY, note: expect.stringMatching(/date/) });
    expect(unread).toBe(1);
  });

  it("leaves refunds and redemptions out of income", async () => {
    prism(["refund", "redemption"]);
    const { rows } = await reviewDocument(user, statement([line("2026-12-03", "Refund", "", "200"), line("2026-12-05", "FD closed", "", "50,000")]), TODAY);
    expect(rows.every((r) => !r.include && r.note?.includes("isn't income"))).toBe(true);
  });

  it("masks card, account and PAN numbers", async () => {
    prism(["expense"]);
    const { rows } = await reviewDocument(user, statement([line("2026-12-03", "Card 4111 1111 1111 1234 ABCDE1234F", "10")]), TODAY);
    expect(rows[0].name).not.toMatch(/4111|ABCDE/);
    expect(JSON.stringify(vi.mocked(decide).mock.lastCall)).not.toMatch(/4111|ABCDE/);
  });

  it("reads the amount on a deposit receipt as invested", async () => {
    prism(["fd"], 0.95, "investment");
    const { rows, moneyOut } = await reviewDocument(
      user, statement([line("2026-12-05", "Deposit amount", "", "1,00,000.00", { rate: "7.25% p.a.", matures_on: "2027-12-05" })]), TODAY,
    );
    expect(rows[0]).toMatchObject({ type: "fd", name: "Demo Bank", rate: "7.25", maturesOn: "2027-12-05", incoming: false });
    expect(moneyOut).toBe("₹1,00,000");
  });
});

describe("saving a file", () => {
  const row = (patch: Partial<ReviewRow>): ReviewRow => ({
    type: "expense", date: "2026-12-03", name: "Shop", amount: "500.00", incoming: false, category: "food",
    sure: 95, method: "upi", rate: "", maturesOn: "", units: "", include: true, note: null, ...patch,
  });

  it("counts only real spending", async () => {
    await saveImport(user, {
      issuer: "Demo Bank",
      rows: [
        row({}),
        row({ type: "card_bill", amount: "12,450", category: null, method: "net_banking" }),
        row({ type: "cash_withdrawal", amount: "5,000", category: null, method: "net_banking" }),
        row({ type: "own_transfer", amount: "9,000", category: null, method: "net_banking" }),
        row({ type: "fd", name: "Demo Bank", amount: "50,000", rate: "7.1", maturesOn: "2027-12-03", category: null }),
        row({ amount: "777", include: false }),
      ],
    }, TODAY);
    expect((await month()).total).toBe("₹500");
    expect((await getPortfolio(user, TODAY)).invested).toBe("₹50,000");
  });

  it("asks for what an investment is missing and saves nothing", async () => {
    await expect(saveImport(user, { issuer: "", rows: [row({}), row({ type: "fd", name: "Demo Bank" })] }, TODAY)).rejects.toThrow(/interest rate/);
    await expect(saveImport(user, { issuer: "", rows: [row({}), row({ type: "equity", name: "Demo Ltd" })] }, TODAY)).rejects.toThrow(/how many shares/);
    expect(await recentEntries(user)).toEqual([]);
  });

  it("takes investments back if an entry is wrong", async () => {
    const rows = [row({ type: "mutual_fund", name: "Demo Fund" }), row({ date: "2027-01-01" })];
    await expect(saveImport(user, { issuer: "", rows }, TODAY)).rejects.toThrow(/future/);
    expect((await getPortfolio(user, TODAY)).holdings).toEqual([]);
  });
});

describe("locked PDFs", () => {
  const locked = new Uint8Array(readFileSync("tests/files/locked.pdf"));
  it("asks for the password, then opens it", async () => {
    await expect(openPdf(locked)).rejects.toThrow(PasswordError);
    await expect(openPdf(locked, "wrong")).rejects.toThrow(PasswordError);
    const open = await openPdf(locked, "MEEN0101");
    await expect(openPdf(open)).resolves.toBe(open);
  });
  it("leaves an open PDF as it is", async () => {
    const plain = new Uint8Array(readFileSync("tests/files/statement.pdf"));
    expect(await openPdf(plain)).toBe(plain);
  });
});

describe("daily limits", () => {
  // The shared counter lives on between runs, so start it from nothing and put it back after.
  const shared = eq(dailyUsage.who, "everyone");
  let before: (typeof dailyUsage.$inferSelect)[];
  beforeEach(async () => {
    before = await getDb().delete(dailyUsage).where(shared).returning();
  });
  afterEach(async () => {
    await getDb().delete(dailyUsage).where(shared);
    if (before.length) await getDb().insert(dailyUsage).values(before);
  });

  it("stops one person after their share", async () => {
    const uses = [];
    for (let i = 0; i < 11; i++) uses.push(await overLimit(user, "file"));
    expect(uses.slice(0, 10).every((u) => u === null)).toBe(true);
    expect(uses[10]).toMatch(/today's limit/);
    expect(await overLimit(user, "pitch")).toBeNull();
    await getDb().delete(dailyUsage).where(eq(dailyUsage.who, user));
  });
});
