import type postgres from "postgres";

type Sql = postgres.Sql | postgres.TransactionSql;

export type ActiveAgent = { id: string; name: string; taskNumber: number };

export type SidebarData = {
  /** Name of the user's first workspace, or null while they have none. */
  workspaceName: string | null;
  /** The workspace's top-level agents that are running now, by task number. */
  activeAgents: ActiveAgent[];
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
      w.name as "workspaceName",
      (
        select coalesce(
          json_agg(
            json_build_object('id', a.id, 'name', a.name, 'taskNumber', t.number)
            order by t.number
          ),
          '[]'
        )
        from public.agents a
        join public.tasks t on t.id = a.task_id
        where a.workspace_id = m.workspace_id
          and a.parent_agent_id is null
          and a.status = 'running'
      ) as "activeAgents",
      (
        select count(*)::int from public.approvals p
        where p.workspace_id = m.workspace_id and p.status = 'pending'
      ) as "pendingApprovals"
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = ${userId}
    order by m.created_at, m.id
    limit 1
  `;
  return me ? { ...me } : null;
}
