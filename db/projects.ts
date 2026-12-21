import type postgres from "postgres";

type Sql = postgres.Sql | postgres.TransactionSql;

export type ProjectSummary = {
  id: string;
  name: string;
  /** Top-level tasks (sub-tasks are not counted). */
  taskCount: number;
  /** Top-level tasks with status "done". */
  doneCount: number;
  /** Top-level agents on the project's tasks that are not finished. */
  activeAgents: number;
  /** Every agent that ever worked on the project (sub-agents included). */
  agentCount: number;
  /** People in the project: its creator first, then task assignees by name. */
  people: string[];
  /** The user created the project, or does one of its tasks (or an agent they made does). */
  mine: boolean;
};

export type ProjectsData = {
  workspace: { name: string };
  /** Owners, admins and members may create projects; viewers may not. */
  canCreate: boolean;
  /** Oldest first, so a new project lands at the end of the grid. */
  projects: ProjectSummary[];
};

/** Statuses of an agent that still works on its task (same as the dashboard). */
const ACTIVE_AGENT = ["idle", "running", "awaiting_approval"];

type Membership = { workspaceId: string; workspaceName: string; role: string };

async function firstMembership(
  sql: Sql,
  userId: string,
): Promise<Membership | undefined> {
  const [me] = await sql<Membership[]>`
    select m.workspace_id as "workspaceId", w.name as "workspaceName", m.role
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = ${userId}
    order by m.created_at, m.id
    limit 1
  `;
  return me;
}

async function summaries(
  sql: Sql,
  userId: string,
  workspaceId: string,
  projectId: string | null,
): Promise<ProjectSummary[]> {
  const rows = await sql<ProjectSummary[]>`
    select
      p.id,
      p.name,
      count(t.id)::int as "taskCount",
      count(t.id) filter (where t.status = 'done')::int as "doneCount",
      (
        select count(*)::int
        from public.agents a
        join public.tasks at on at.id = a.task_id
        where at.project_id = p.id
          and a.parent_agent_id is null
          and a.status = any(${ACTIVE_AGENT}::public.agent_status[])
      ) as "activeAgents",
      (
        select count(*)::int
        from public.agents a
        join public.tasks at on at.id = a.task_id
        where at.project_id = p.id
      ) as "agentCount",
      coalesce((
        select array_agg(x.display_name order by x.ord, x.display_name)
        from (
          select m.display_name, min(case when m.user_id = p.created_by then 0 else 1 end) as ord
          from public.members m
          where m.workspace_id = p.workspace_id
            and (
              m.user_id = p.created_by
              or m.user_id in (
                select pt.assignee_user_id from public.tasks pt where pt.project_id = p.id
              )
            )
          group by m.user_id, m.display_name
        ) x
      ), '{}') as people,
      (
        p.created_by = ${userId}
        or exists (
          select 1
          from public.tasks mt
          left join public.agents ma on ma.id = mt.assignee_agent_id
          where mt.project_id = p.id
            and (mt.assignee_user_id = ${userId} or ma.created_by = ${userId})
        )
      ) as mine
    from public.projects p
    left join public.tasks t on t.project_id = p.id and t.parent_task_id is null
    where p.workspace_id = ${workspaceId}
      and (${projectId}::uuid is null or p.id = ${projectId}::uuid)
    group by p.id
    order by p.created_at, p.id
  `;
  return [...rows];
}

/**
 * Loads the projects list (screen 04) for one user, in the user's first
 * workspace. Returns null when the user has no workspace.
 *
 * Runs with whatever role the connection has, so under RLS (see
 * `lib/db/as-user.ts`) it only reads what the user may see.
 */
export async function loadProjects(
  sql: Sql,
  userId: string,
): Promise<ProjectsData | null> {
  const me = await firstMembership(sql, userId);
  if (!me) return null;
  return {
    workspace: { name: me.workspaceName },
    canCreate: me.role !== "viewer",
    projects: await summaries(sql, userId, me.workspaceId, null),
  };
}

export type CreateProjectResult =
  | { status: "ok"; project: ProjectSummary }
  | { status: "no_workspace" }
  | { status: "forbidden" };

/**
 * Creates an empty project in the user's first workspace. Viewers get
 * "forbidden" (RLS would refuse the insert as well).
 */
export async function createProject(
  sql: Sql,
  userId: string,
  name: string,
): Promise<CreateProjectResult> {
  const me = await firstMembership(sql, userId);
  if (!me) return { status: "no_workspace" };
  if (me.role === "viewer") return { status: "forbidden" };

  const [row] = await sql<{ id: string }[]>`
    insert into public.projects (workspace_id, name, created_by)
    values (${me.workspaceId}, ${name}, ${userId})
    returning id
  `;
  const [project] = await summaries(sql, userId, me.workspaceId, row!.id);
  return { status: "ok", project: project! };
}
