import "server-only";
import { loadDashboard, type DashboardData } from "@/db/dashboard";
import { asUser, currentUserId } from "@/lib/db/as-user";

export type DashboardResult =
  | { status: "ok"; data: DashboardData }
  | { status: "signed_out" }
  | { status: "no_workspace" };

/**
 * Loads the dashboard for the signed-in user. The queries run as that user
 * (role `authenticated` with their JWT claims), so row level security limits
 * them to the user's own workspace.
 */
export async function loadDashboardForCurrentUser(): Promise<DashboardResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };

  const data = await asUser(userId, (tx) => loadDashboard(tx, userId));

  return data ? { status: "ok", data } : { status: "no_workspace" };
}
