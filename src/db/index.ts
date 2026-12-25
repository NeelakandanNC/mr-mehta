import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Supabase's transaction pooler does not support prepared statements.
  const client = postgres(url, { prepare: false, max: 5 });
  return drizzle({ client, schema, casing: "snake_case" });
}

type Database = ReturnType<typeof connect>;
const cache = globalThis as unknown as { __db?: Database };

/** Opened on first use, so a build does not need a database. */
export function getDb(): Database {
  return (cache.__db ??= connect());
}

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
