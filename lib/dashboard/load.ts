import "server-only";
import postgres from "postgres";
import { loadDashboard, type DashboardData } from "@/db/dashboard";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type DashboardResult =
  | { status: "ok"; data: DashboardData }
  | { status: "signed_out" }
  | { status: "no_workspace" };

const globalForSql = globalThis as unknown as { humanaiSql?: postgres.Sql };

/** One postgres-js pool per process (dev reloads keep it). */
function getSql(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  globalForSql.humanaiSql ??= postgres(url, { prepare: false });
  return globalForSql.humanaiSql;
}

/** The signed-in user's id from the Supabase session, or null. */
async function currentUserId(): Promise<string | null> {
  if (!getSupabaseEnv()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return typeof sub === "string" ? sub : null;
}

/**
 * Loads the dashboard for the signed-in user. The queries run as that user
 * (role `authenticated` with their JWT claims), so row level security limits
 * them to the user's own workspace.
 */
export async function loadDashboardForCurrentUser(): Promise<DashboardResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };

  const data = await getSql().begin(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`set local role authenticated`;
    return loadDashboard(tx, userId);
  });

  return data ? { status: "ok", data } : { status: "no_workspace" };
}
