import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { families, familyInvites, familyMembers } from "@/db/schema";
import type { FamilyView } from "@/lib/cards";
import { friendlyDate, todayIST } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { getPortfolio, loadHoldings } from "./holdings";
import { queryIncome, querySpending } from "./spending";
import { InputError } from "./transactions";

export type Share = "totals" | "full";
const INVITE_DAYS = 7;
const MAX_MEMBERS = 10;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const clean = (value: string, what: string) => {
  const text = value.trim().slice(0, 40);
  if (!text) throw new InputError(`Enter ${what}.`);
  return text;
};
const already = () => new InputError("You are already in a family. Leave it first.");

async function membership(userId: string) {
  const [row] = await getDb().select().from(familyMembers).where(eq(familyMembers.userId, userId));
  return row ?? null;
}

export async function createFamily(userId: string, name: string, displayName: string): Promise<string> {
  const values = { name: clean(name, "a family name") };
  const member = clean(displayName, "your name");
  return getDb().transaction(async (tx) => {
    const [family] = await tx.insert(families).values(values).returning({ id: families.id });
    const joined = await tx
      .insert(familyMembers)
      .values({ userId, familyId: family.id, displayName: member })
      .onConflictDoNothing()
      .returning({ userId: familyMembers.userId });
    if (joined.length === 0) throw already();
    return family.id;
  });
}

/** Returns the secret for a single-use link. It cannot be read back later. */
export async function createInvite(userId: string): Promise<string> {
  const member = await membership(userId);
  if (!member) throw new InputError("Create a family first.");
  const token = randomBytes(24).toString("base64url");
  await getDb().insert(familyInvites).values({
    familyId: member.familyId,
    createdBy: userId,
    tokenHash: hash(token),
    expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
  });
  return token;
}

const usable = (token: string) =>
  and(eq(familyInvites.tokenHash, hash(token)), isNull(familyInvites.usedAt), gt(familyInvites.expiresAt, new Date()));

/** Stops a link you made from working. */
export async function cancelInvite(userId: string, id: string): Promise<void> {
  await getDb()
    .delete(familyInvites)
    .where(and(eq(familyInvites.id, id), eq(familyInvites.createdBy, userId), isNull(familyInvites.usedAt)));
}

const pendingInvites = (userId: string, familyId: string) =>
  getDb()
    .select({ id: familyInvites.id, expiresAt: familyInvites.expiresAt })
    .from(familyInvites)
    .where(
      and(
        eq(familyInvites.createdBy, userId),
        eq(familyInvites.familyId, familyId),
        isNull(familyInvites.usedAt),
        gt(familyInvites.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(familyInvites.expiresAt));

export async function previewInvite(token: string): Promise<{ familyName: string; from: string | null } | null> {
  const [row] = await getDb()
    .select({ familyName: families.name, from: familyMembers.displayName })
    .from(familyInvites)
    .innerJoin(families, eq(families.id, familyInvites.familyId))
    .leftJoin(
      familyMembers,
      and(eq(familyMembers.userId, familyInvites.createdBy), eq(familyMembers.familyId, familyInvites.familyId)),
    )
    .where(usable(token));
  return row ?? null;
}

export async function joinFamily(userId: string, token: string, displayName: string, share: Share): Promise<void> {
  const name = clean(displayName, "your name");
  await getDb().transaction(async (tx) => {
    // Claiming the link and joining succeed or fail together.
    const [invite] = await tx
      .update(familyInvites)
      .set({ usedAt: new Date() })
      .where(usable(token))
      .returning({ familyId: familyInvites.familyId });
    if (!invite) throw new InputError("This invite has expired or was already used. Ask for a new one.");
    const members = await tx
      .select({ userId: familyMembers.userId })
      .from(familyMembers)
      .where(eq(familyMembers.familyId, invite.familyId));
    if (members.length >= MAX_MEMBERS) throw new InputError("This family is full.");
    const joined = await tx
      .insert(familyMembers)
      .values({ userId, familyId: invite.familyId, displayName: name, share })
      .onConflictDoNothing()
      .returning({ userId: familyMembers.userId });
    if (joined.length === 0) throw already();
  });
}

export async function setShare(userId: string, share: Share): Promise<void> {
  await getDb().update(familyMembers).set({ share }).where(eq(familyMembers.userId, userId));
}

export async function leaveFamily(userId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [left] = await tx
      .delete(familyMembers)
      .where(eq(familyMembers.userId, userId))
      .returning({ familyId: familyMembers.familyId });
    if (!left) return;
    const rest = await tx
      .select({ userId: familyMembers.userId })
      .from(familyMembers)
      .where(eq(familyMembers.familyId, left.familyId))
      .limit(1);
    if (rest.length === 0) await tx.delete(families).where(eq(families.id, left.familyId));
  });
}

const paise = (formatted: { totalPaise: string }) => BigInt(formatted.totalPaise);

/** This month's money and current investments, split by member. Read-only. */
export async function getFamily(userId: string, today = todayIST()): Promise<FamilyView | null> {
  const mine = await membership(userId);
  if (!mine) return null;
  const db = getDb();
  const [[family], members, invites] = await Promise.all([
    db.select().from(families).where(eq(families.id, mine.familyId)),
    db.select().from(familyMembers).where(eq(familyMembers.familyId, mine.familyId)).orderBy(asc(familyMembers.joinedAt)),
    pendingInvites(userId, mine.familyId),
  ]);

  const rows = await Promise.all(
    members.map(async (member) => {
      const isYou = member.userId === userId;
      const period = { period: "this_month" as const };
      const [held, income, spending] = await Promise.all([
        loadHoldings(member.userId, today),
        queryIncome(member.userId, period, today),
        querySpending(member.userId, period, today),
      ]);
      const visible = isYou || member.share === "full";
      return {
        member,
        isYou,
        invested: held.reduce((sum, h) => sum + h.value, 0n),
        income: paise(income),
        spent: paise(spending),
        details: visible
          ? {
              mix: (await getPortfolio(member.userId, today)).mix.map(({ label, amount }) => ({ label, amount })),
              spending: spending.categories.slice(0, 5).map(({ label, amount }) => ({ label, amount })),
            }
          : null,
      };
    }),
  );
  const total = (key: "invested" | "income" | "spent") => rows.reduce((sum, r) => sum + r[key], 0n);
  const largest = rows.flatMap((r) => [r.income, r.spent]).reduce((a, b) => (b > a ? b : a), 1n);
  const width = (value: bigint) => Number((value * 1000n) / largest) / 10;

  return {
    name: family.name,
    invested: formatINR(total("invested")),
    income: formatINR(total("income")),
    spent: formatINR(total("spent")),
    yourShare: mine.share,
    invites: invites.map((i) => ({ id: i.id, expires: friendlyDate(todayIST(i.expiresAt), today) })),
    members: rows.map((r) => ({
      name: r.member.displayName,
      isYou: r.isYou,
      share: r.member.share,
      invested: formatINR(r.invested),
      income: formatINR(r.income),
      spent: formatINR(r.spent),
      incomeWidth: width(r.income),
      spentWidth: width(r.spent),
      details: r.details,
    })),
  };
}
