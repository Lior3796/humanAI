import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "./schema";

export { schema };

export type Database = PostgresJsDatabase<typeof schema>;

/**
 * Server-side database access with Drizzle over postgres-js.
 *
 * Connects with `DATABASE_URL` as the `postgres` role, which bypasses row
 * level security. Use it in trusted server code (route handlers, server
 * actions, Inngest functions) and check workspace membership yourself; use
 * the Supabase client for queries that should run as the signed-in user.
 */
export function createDb(url = process.env.DATABASE_URL): {
  db: Database;
  client: postgres.Sql;
} {
  if (!url) {
    throw new Error("DATABASE_URL is not set. See .env.example.");
  }
  // `prepare: false` keeps it working behind Supabase's transaction pooler.
  const client = postgres(url, { prepare: false });
  return { db: drizzle(client, { schema }), client };
}

const globalForDb = globalThis as unknown as { humanaiDb?: Database };

/** A shared connection, created on first use (one per process in dev). */
export function getDb(): Database {
  globalForDb.humanaiDb ??= createDb().db;
  return globalForDb.humanaiDb;
}
