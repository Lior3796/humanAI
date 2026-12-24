import type postgres from "postgres";

type Sql = postgres.Sql | postgres.TransactionSql;

export type SidebarData = {
  /** Display name, or the email while the user has no workspace. */
  userName: string;
  /** Pending approvals in the user's first workspace. */
  pendingApprovals: number;
};

/**
 * Loads what the sidebar shows for one user, from their first workspace (the
 * same one as `db/dashboard.ts`). Returns null when the user has no workspace.
 */
export async function loadSidebar(
  sql: Sql,
  userId: string,
): Promise<SidebarData | null> {
  const [me] = await sql<SidebarData[]>`
    select
      m.display_name as "userName",
      (
        select count(*)::int from public.approvals p
        where p.workspace_id = m.workspace_id and p.status = 'pending'
      ) as "pendingApprovals"
    from public.members m
    where m.user_id = ${userId}
    order by m.created_at, m.id
    limit 1
  `;
  return me ? { ...me } : null;
}
