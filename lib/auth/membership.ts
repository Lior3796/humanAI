import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * True when the signed-in user belongs to at least one workspace, i.e. has a
 * row in `public.members` (the table comes with the DB schema, issue #4; RLS
 * lets users read their own rows). Any error, including "relation does not
 * exist" before that migration runs, counts as "no membership", so the user
 * is sent to onboarding.
 */
export async function hasMembership(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("members")
      .select("user_id")
      .eq("user_id", userId)
      .limit(1);
    if (error) return false;
    return (data?.length ?? 0) > 0;
  } catch {
    return false;
  }
}
