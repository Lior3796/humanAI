import type postgres from "postgres";

import type { Task } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type ListTask = {
  number: number;
  title: string;
  status: Task["status"];
  priority: Task["priority"];
  /** "YYYY-MM-DD", or null when the task has no due date. */
  dueDate: string | null;
  assigneeKind: "human" | "agent" | null;
  assigneeName: string | null;
  /** Sum of every agent run on the task (sub-agents included), or null. */
  costUsd: number | null;
};

export type TaskListData = {
  workspace: { name: string };
  project: { id: string; name: string };
  /** The database's current date, "YYYY-MM-DD". */
  today: string;
  /** Top-level tasks of the project. */
  tasks: ListTask[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Loads the list view (screen 06) of one project in the user's first
 * workspace. `projectId` that is not a UUID (such as the sidebar's demo id)
 * opens the workspace's first project. Returns null when the user has no
 * workspace or the project is not in it.
 *
 * Runs with whatever role the connection has, so under RLS (see
 * `lib/db/as-user.ts`) it only reads what the user may see.
 */
export async function loadTaskList(
  sql: Sql,
  userId: string,
  projectId: string,
): Promise<TaskListData | null> {
  const byId = UUID.test(projectId) ? projectId : null;
  const [head] = await sql<
    {
      workspaceName: string;
      projectId: string;
      projectName: string;
      today: string;
    }[]
  >`
    select
      w.name as "workspaceName",
      p.id as "projectId",
      p.name as "projectName",
      current_date::text as today
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
    join public.projects p on p.workspace_id = w.id
    where m.user_id = ${userId}
      and (${byId}::uuid is null or p.id = ${byId}::uuid)
    order by m.created_at, m.id, p.created_at, p.id
    limit 1
  `;
  if (!head) return null;

  const tasks = await sql<ListTask[]>`
    select
      t.number,
      t.title,
      t.status,
      t.priority,
      t.due_date::text as "dueDate",
      case
        when t.assignee_agent_id is not null then 'agent'
        when t.assignee_user_id is not null then 'human'
      end as "assigneeKind",
      coalesce(a.name, m.display_name) as "assigneeName",
      runs.cost::float8 as "costUsd"
    from public.tasks t
    left join public.agents a on a.id = t.assignee_agent_id
    left join public.members m
      on m.user_id = t.assignee_user_id and m.workspace_id = t.workspace_id
    left join lateral (
      select sum(r.cost_usd) as cost from public.agent_runs r where r.task_id = t.id
    ) runs on true
    where t.project_id = ${head.projectId} and t.parent_task_id is null
    order by t.number
  `;

  return {
    workspace: { name: head.workspaceName },
    project: { id: head.projectId, name: head.projectName },
    today: head.today,
    tasks: [...tasks],
  };
}
