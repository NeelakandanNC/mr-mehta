import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "./db";
import { getDb } from "@/db";
import { families, familyInvites, familyMembers } from "@/db/schema";
import {
  cancelInvite, createFamily, createInvite, getFamily, joinFamily, leaveFamily, previewInvite, setShare,
} from "@/server/family";
import { addHoldings, removeLots, updatePrice } from "@/server/holdings";
import { addTransactions, editTransaction, InputError, undo } from "@/server/transactions";

const TODAY = "2026-12-25";
let asha: string;
let ravi: string;

async function money(userId: string, spent: string, earned: string) {
  const entries = await addTransactions({
    userId, batchId: randomUUID(), entryMethod: "text", today: TODAY,
    entries: [
      { kind: "expense", amount: spent, category: "food", source: { method: "cash" } },
      { kind: "income", amount: earned, category: "salary", source: { method: "upi" } },
    ],
  });
  const [holding] = await addHoldings({
    userId, batchId: randomUUID(), entryMethod: "text", today: TODAY,
    items: [{ type: "equity", name: "Secret Ltd", units: "10", price: "100", date: TODAY }],
  });
  return { entry: entries[0], holding };
}
async function paired(share: "totals" | "full" = "totals") {
  await createFamily(asha, "Home", "Asha");
  await joinFamily(ravi, await createInvite(asha), "Ravi", share);
}

beforeEach(async () => {
  [asha, ravi] = await Promise.all([createUser(), createUser()]);
});
afterAll(deleteUsers);

describe("invites", () => {
  it("shows the family before joining, and joins only on acceptance", async () => {
    await createFamily(asha, "Home", "Asha");
    const token = await createInvite(asha);
    expect(await previewInvite(token)).toMatchObject({ familyName: "Home" });
    expect(await getFamily(ravi, TODAY)).toBeNull();
    await joinFamily(ravi, token, "Ravi", "totals");
    expect((await getFamily(ravi, TODAY))!.members.map((m) => m.name)).toEqual(["Asha", "Ravi"]);
  });

  it("lists them to their maker, names who sent it, and can cancel one", async () => {
    await createFamily(asha, "Home", "Asha");
    const token = await createInvite(asha);
    expect(await previewInvite(token)).toEqual({ familyName: "Home", from: "Asha" });
    const [invite] = (await getFamily(asha, TODAY))!.invites;
    await cancelInvite(ravi, invite.id);
    expect(await previewInvite(token)).not.toBeNull();
    await cancelInvite(asha, invite.id);
    expect(await previewInvite(token)).toBeNull();
    expect((await getFamily(asha, TODAY))!.invites).toEqual([]);
  });

  it("works once", async () => {
    await createFamily(asha, "Home", "Asha");
    const token = await createInvite(asha);
    await joinFamily(ravi, token, "Ravi", "totals");
    await expect(joinFamily(await createUser(), token, "Third", "totals")).rejects.toThrow(InputError);
  });

  it("lets only one of two people racing for a link in", async () => {
    await createFamily(asha, "Home", "Asha");
    const token = await createInvite(asha);
    const other = await createUser();
    const results = await Promise.allSettled([
      joinFamily(ravi, token, "Ravi", "totals"),
      joinFamily(other, token, "Other", "totals"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("expires after 7 days", async () => {
    await createFamily(asha, "Home", "Asha");
    const token = await createInvite(asha);
    const [row] = await getDb().select().from(familyInvites).where(eq(familyInvites.createdBy, asha));
    const days = (row.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
    await getDb().update(familyInvites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(familyInvites.id, row.id));
    expect(await previewInvite(token)).toBeNull();
    await expect(joinFamily(ravi, token, "Ravi", "totals")).rejects.toThrow(InputError);
  });

  it("does not store the link itself", async () => {
    await createFamily(asha, "Home", "Asha");
    const token = await createInvite(asha);
    const [row] = await getDb().select().from(familyInvites).where(eq(familyInvites.createdBy, asha));
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("needs a family to invite to, and allows one family each", async () => {
    await expect(createInvite(ravi)).rejects.toThrow(InputError);
    await createFamily(asha, "Home", "Asha");
    await expect(createFamily(asha, "Second", "Asha")).rejects.toThrow(InputError);
    await createFamily(ravi, "Other", "Ravi");
    const token = await createInvite(asha);
    await expect(joinFamily(ravi, token, "Ravi", "totals")).rejects.toThrow(InputError);
    // The failed attempt must not use up the link.
    expect(await previewInvite(token)).not.toBeNull();
  });
});

describe("what members see", () => {
  it("combines totals and splits them by member", async () => {
    await Promise.all([money(asha, "500", "50000"), money(ravi, "700", "30000")]);
    await paired();
    const family = (await getFamily(asha, TODAY))!;
    expect([family.invested, family.income, family.spent]).toEqual(["₹2,000", "₹80,000", "₹1,200"]);
    expect(family.members.map((m) => [m.name, m.isYou, m.spent])).toEqual([
      ["Asha", true, "₹500"],
      ["Ravi", false, "₹700"],
    ]);
  });

  it("shares only totals by default, to every other member", async () => {
    await money(ravi, "700", "30000");
    await paired();
    const seen = (await getFamily(asha, TODAY))!.members.find((m) => m.name === "Ravi")!;
    expect(seen.share).toBe("totals");
    expect(seen.details).toBeNull();
    expect(JSON.stringify(await getFamily(asha, TODAY))).not.toMatch(/Secret|Food|Shares/);
    // You always see your own details.
    expect((await getFamily(ravi, TODAY))!.members.find((m) => m.isYou)!.details).not.toBeNull();
  });

  it("shows details once shared, and hides them again when changed", async () => {
    await money(ravi, "700", "30000");
    await paired("full");
    const seen = async () => (await getFamily(asha, TODAY))!.members.find((m) => m.name === "Ravi")!;
    expect((await seen()).details!.spending).toEqual([{ label: "Food", amount: "₹700" }]);
    await setShare(ravi, "totals");
    expect((await seen()).details).toBeNull();
  });

  it("stops sharing on leaving and removes an empty family", async () => {
    await money(ravi, "700", "30000");
    await paired();
    await leaveFamily(ravi);
    expect((await getFamily(asha, TODAY))!.members).toHaveLength(1);
    expect((await getFamily(asha, TODAY))!.spent).toBe("₹0");
    expect(await getFamily(ravi, TODAY)).toBeNull();
    const [{ familyId }] = await getDb().select().from(familyMembers).where(eq(familyMembers.userId, asha));
    await leaveFamily(asha);
    expect(await getDb().select().from(families).where(eq(families.id, familyId))).toHaveLength(0);
  });

  it("never lets a member change another's data", async () => {
    const { entry, holding } = await money(ravi, "700", "30000");
    await paired("full");
    await expect(editTransaction(asha, entry.id, { amount: "1" }, TODAY)).rejects.toThrow(InputError);
    expect(await undo(asha, { id: entry.id })).toEqual([]);
    expect(await removeLots(asha, { holdingId: holding.id })).toBe(0);
    await expect(updatePrice(asha, holding.id, { price: "1" }, TODAY)).rejects.toThrow(InputError);
    expect((await getFamily(ravi, TODAY))!.members.find((m) => m.isYou)!.spent).toBe("₹700");
  });

  it("keeps outsiders out", async () => {
    await paired("full");
    expect(await getFamily(await createUser(), TODAY)).toBeNull();
  });
});
