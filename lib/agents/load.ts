import "server-only";
import { loadAgents, type AgentsData } from "@/db/agents";
import { asUser, currentUserId } from "@/lib/db/as-user";

export type AgentsResult =
  | { status: "ok"; data: AgentsData }
  | { status: "signed_out" }
  | { status: "no_workspace" };

/** The agents screen for the signed-in user, read under RLS. */
export async function loadAgentsForCurrentUser(): Promise<AgentsResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) => loadAgents(tx, userId));
  return data ? { status: "ok", data } : { status: "no_workspace" };
}
