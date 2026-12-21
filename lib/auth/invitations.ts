import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Turns the signed-in user's open invitations into workspace memberships
 * (`public.accept_invitations()`, issue #6). Returns how many workspaces they
 * joined; any error counts as none, so sign-in never fails because of it.
 */
export async function acceptInvitations(
  supabase: SupabaseClient,
): Promise<number> {
  try {
    const { data, error } = await supabase.rpc("accept_invitations");
    if (error || typeof data !== "number") return 0;
    return data;
  } catch {
    return 0;
  }
}
