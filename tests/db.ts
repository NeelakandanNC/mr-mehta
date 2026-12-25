import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

try {
  process.loadEnvFile(".env.local");
} catch {
  // CI may set the variables directly.
}

// These tests create and delete users, so they must never reach a real project.
const url = process.env.DATABASE_URL ?? "";
if (!/@(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error("Database tests only run against a local DATABASE_URL. Run `npm run db:start`.");
}

const created: string[] = [];

export async function createUser(): Promise<string> {
  const id = randomUUID();
  await getDb().execute(sql`insert into auth.users (id, is_anonymous) values (${id}, true)`);
  created.push(id);
  return id;
}

export async function deleteUsers() {
  for (const id of created.splice(0)) {
    await getDb().execute(sql`delete from auth.users where id = ${id}`);
  }
}
