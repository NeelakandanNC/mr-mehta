import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "./db";
import { addHoldings, updatePrice } from "@/server/holdings";
import { getPlan, removeFromPlan, saveDebt, saveDebtPlan, saveGoal } from "@/server/plan";
import { ownProfile, publicProfile, removeProfile, saveProfile } from "@/server/profile";
import { addTransactions, type NewEntry } from "@/server/transactions";

const TODAY = "2026-12-27";
let user: string;
let other: string;
const add = (entries: NewEntry[]) =>
  addTransactions({ userId: user, batchId: randomUUID(), entryMethod: "text", entries, today: TODAY });

beforeEach(async () => {
  [user, other] = await Promise.all([createUser(), createUser()]);
});
afterAll(deleteUsers);

describe("goals", () => {
  it("works out what to save each month, and changes a goal by its name", async () => {
    await saveGoal(user, { name: "Bike", target: "1.2 lakh", in_months: 12 }, TODAY);
    expect((await getPlan(user, TODAY)).goals[0]).toMatchObject({ target: "₹1,20,000", monthly: "₹10,000", progress: 0, due: "27 Dec 2027" });
    await saveGoal(user, { name: "bike", saved: "60000" }, TODAY);
    const plan = await getPlan(user, TODAY);
    expect(plan.goals).toHaveLength(1);
    expect(plan.goals[0]).toMatchObject({ monthly: "₹5,000", progress: 50, left: "₹60,000" });
    expect(plan.needed).toBe("₹5,000");
  });
  it("asks for what is missing and refuses a past date", async () => {
    await expect(saveGoal(user, { name: "Bike", in_months: 5 }, TODAY)).rejects.toThrow(/how much/);
    await expect(saveGoal(user, { name: "Bike", target: "5000" }, TODAY)).rejects.toThrow(/by when/);
    await expect(saveGoal(user, { name: "Bike", target: "5000", due: TODAY }, TODAY)).rejects.toThrow(/after today/);
  });
  it("marks a goal reached, and one whose date has passed", async () => {
    await saveGoal(user, { name: "Phone", target: "20000", saved: "25000", in_months: 1 }, TODAY);
    await saveGoal(user, { name: "Trip", target: "20000", in_months: 1 }, TODAY);
    const later = await getPlan(user, "2027-03-01");
    expect(later.goals.map((g) => [g.reached, g.late, g.progress])).toEqual([[true, false, 100], [false, true, 0]]);
  });
});

describe("debts", () => {
  it("shows when loans end and what extra saves", async () => {
    await saveDebt(user, { name: "Card", balance: "50000", rate: "36", monthly: "3000" });
    await saveDebt(user, { name: "Bike loan", balance: "20000", rate: "10", monthly: "1000" });
    const usual = (await getPlan(user, TODAY)).payoff!;
    await saveDebtPlan(user, { extra: "4000" });
    const plan = await getPlan(user, TODAY);
    expect(plan.owed).toBe("₹70,000");
    expect(plan.payoff!.saves).not.toBeNull();
    expect(plan.payoff!.sooner).not.toBeNull();
    expect(plan.payoff!.interest).not.toBe(usual.interest);
    expect(plan.debts.every((d) => d.clearBy)).toBe(true);
  });
  it("says so when a payment never clears a loan, and handles a cleared one", async () => {
    await saveDebt(user, { name: "Card", balance: "1 lakh", rate: "42", monthly: "3000" });
    expect(await getPlan(user, TODAY)).toMatchObject({ payoff: null, problem: expect.stringMatching(/keeps growing/) });
    await saveDebt(user, { name: "card", balance: "0" });
    expect(await getPlan(user, TODAY)).toMatchObject({ payoff: null, problem: null, owed: "₹0", debts: [{ cleared: true }] });
  });
  it("needs the rate, and turns down impossible ones", async () => {
    await expect(saveDebt(user, { name: "Loan", balance: "5000", monthly: "500" })).rejects.toThrow(/interest rate/);
    await expect(saveDebt(user, { name: "Loan", balance: "5000", rate: "400", monthly: "500" })).rejects.toThrow(/60%/);
  });
});

it("compares the plan with what is really left each month", async () => {
  expect((await getPlan(user, TODAY)).budget).toBeNull();
  await add([
    { kind: "income", amount: "50000", category: "salary", date: "2026-11-01" },
    { kind: "expense", amount: "42000", category: "food", date: "2026-11-05" },
    // This month is not over, so it does not count.
    { kind: "expense", amount: "49000", category: "food", date: "2026-12-05" },
  ]);
  await saveGoal(user, { name: "Bike", target: "1.2 lakh", in_months: 12 }, TODAY);
  expect((await getPlan(user, TODAY)).budget).toEqual({ spare: "₹8,000", months: 1, short: "₹2,000" });
});

it("keeps each person's plan apart", async () => {
  await saveGoal(user, { name: "Bike", target: "5000", in_months: 5 }, TODAY);
  const [goal] = (await getPlan(user, TODAY)).goals;
  expect((await getPlan(other, TODAY)).goals).toEqual([]);
  expect(await removeFromPlan(other, "goal", goal.id)).toBe(false);
  expect(await removeFromPlan(user, "goal", goal.id)).toBe(true);
});

describe("the public page", () => {
  const invest = async () => {
    const [holding] = await addHoldings({
      userId: user, batchId: randomUUID(), entryMethod: "text", today: TODAY,
      items: [{ type: "equity", name: "Secret Ltd", units: "10", price: "1000", date: "2025-01-10", platform: "Hidden Broker" }],
    });
    return holding;
  };

  it("does not exist until it is turned on", async () => {
    await invest();
    expect(await ownProfile(user, TODAY)).toBeNull();
    expect(await publicProfile("abcdefghjkmn", TODAY)).toBeNull();
    expect(await publicProfile(user, TODAY)).toBeNull();
  });

  it("shows percentages with no rupee, holding name or account id anywhere", async () => {
    const holding = await invest();
    await updatePrice(user, holding.id, { price: "1250" }, TODAY);
    await add([
      { kind: "income", amount: "91000", category: "salary", date: "2026-12-01" },
      { kind: "expense", amount: "4000", category: "shopping", merchant: "Private Shop", date: "2026-12-02" },
    ]);
    await saveGoal(user, { name: "Secret goal", target: "77000", saved: "77000", in_months: 2 }, TODAY);
    await saveProfile(user, { name: "Asha", showAmounts: false });
    const { slug } = (await ownProfile(user, TODAY))!;
    const page = (await publicProfile(slug, TODAY))!;
    expect(page).toMatchObject({ name: "Asha", growth: "+25.0%", loss: false, value: null, invested: null });
    expect(page.mix).toEqual([{ type: "equity", label: expect.any(String), share: "100.0", amount: null }]);
    expect(page.achievements.map((a) => a.title)).toEqual(expect.arrayContaining(["A year invested", "Strong saver", "Goal reached"]));
    expect(JSON.stringify(page)).not.toMatch(/₹|Secret|Hidden|Private|12500|91000|77000/);
    expect(JSON.stringify(page)).not.toContain(user);
  });

  it("shows amounts only when chosen, and keeps the same link", async () => {
    await invest();
    await saveProfile(user, { name: "Asha", showAmounts: false });
    const before = (await ownProfile(user, TODAY))!;
    await saveProfile(user, { name: "Asha", showAmounts: true });
    const after = (await ownProfile(user, TODAY))!;
    expect(after.slug).toBe(before.slug);
    expect(after.view).toMatchObject({ value: "₹10,000", invested: "₹10,000" });
  });

  it("stops the old link for good when turned off", async () => {
    await saveProfile(user, { name: "Asha", showAmounts: false });
    const { slug } = (await ownProfile(user, TODAY))!;
    await removeProfile(other);
    expect(await publicProfile(slug, TODAY)).not.toBeNull();
    await removeProfile(user);
    expect(await publicProfile(slug, TODAY)).toBeNull();
    await saveProfile(user, { name: "Asha", showAmounts: false });
    expect((await ownProfile(user, TODAY))!.slug).not.toBe(slug);
  });

  it("claims nothing for someone with no history", async () => {
    await saveProfile(user, { name: "New", showAmounts: true });
    expect((await ownProfile(user, TODAY))!.view).toMatchObject({ growth: null, mix: [], achievements: [] });
  });
});
