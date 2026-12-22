import "server-only";
import postgres from "postgres";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const globalForSql = globalThis as unknown as { humanaiSql?: postgres.Sql };

/** One postgres-js pool per process (dev reloads keep it). */
function getSql(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  globalForSql.humanaiSql ??= postgres(url, { prepare: false });
  return globalForSql.humanaiSql;
}

/** The signed-in user's id from the Supabase session, or null. */
export async function currentUserId(): Promise<string | null> {
  if (!getSupabaseEnv()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return typeof sub === "string" ? sub : null;
}

/** The signed-in user's id and email from the Supabase session, or null. */
export async function currentUser(): Promise<{
  id: string;
  email: string;
} | null> {
  if (!getSupabaseEnv()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (typeof sub !== "string") return null;
  const email = data?.claims?.email;
  return { id: sub, email: typeof email === "string" ? email : "" };
}

/**
 * Runs `fn` in one transaction as `userId`: role `authenticated` with the
 * user's JWT claims, so row level security limits every query to what the
 * user may see and change.
 */
export async function asUser<T>(
  userId: string,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return (await getSql().begin(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`set local role authenticated`;
    return fn(tx);
  })) as T;
}
