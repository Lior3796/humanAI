import "server-only";
import { loadSidebar, type SidebarData } from "@/db/sidebar";
import { asUser, currentUser } from "@/lib/db/as-user";

/**
 * The sidebar's data for the signed-in user, read under RLS; null when signed
 * out. Users without a workspace can open some app routes, so they get their
 * email, no workspace,
 * agents or approvals instead of a redirect.
 */
export async function loadSidebarForCurrentUser(): Promise<SidebarData | null> {
  const user = await currentUser();
  if (!user) return null;
  const data = await asUser(user.id, (tx) => loadSidebar(tx, user.id));
  return (
    data ?? {
      userName: user.email,
      workspaceName: null,
      activeAgents: [],
      pendingApprovals: 0,
    }
  );
}
