import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, {
    max: 5,
    // Supabase's transaction pooler supports neither prepared statements nor several
    // queries in flight on one connection: it stops answering, and the page never loads.
    prepare: false,
    max_pipeline: 1,
    query_timeout: 15,
  });
  return drizzle({ client, schema, casing: "snake_case" });
}

type Database = ReturnType<typeof connect>;
const cache = globalThis as unknown as { __db?: Database };

/** Opened on first use, so a build does not need a database. */
export function getDb(): Database {
  return (cache.__db ??= connect());
}

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
