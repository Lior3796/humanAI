import type postgres from "postgres";

import type { Task } from "./schema";

/** Board columns in display order (screen 05, right to left in RTL). */
export const BOARD_COLUMNS: { status: Task["status"]; label: string }[] = [
  { status: "todo", label: "לביצוע" },
  { status: "in_progress", label: "בעבודה" },
  { status: "awaiting_approval", label: "ממתין לאישור" },
  { status: "done", label: "הושלם" },
];

export type BoardCard = {
  id: string;
  number: number;
  title: string;
  status: Task["status"];
  /** "human" shows a circle with the initial, "agent" a lime "AI" square. */
  assigneeKind: "human" | "agent" | null;
  assigneeName: string | null;
  /** The chip on the card, e.g. "רץ · 3 סוכני משנה", or null. */
  chip: string | null;
  /** The chip is lime (a live agent run) rather than grey. */
  chipAi: boolean;
  /** Sum of all agent runs on the task (sub-agents included), or null. */
  costUsd: string | null;
  /** Order inside the column. */
  position: number;
  /** Assigned to the user, or to an agent the user created. */
  mine: boolean;
};

/**
 * Loads the top-level cards of a project's board with the same data screen 05
 * shows: assignee, agent chip and AI cost. Runs with whatever role the
 * connection has, so under RLS it only returns what the user may see.
 */
export async function loadBoard(
  sql: postgres.Sql | postgres.TransactionSql,
  projectId: string,
  userId: string | null = null,
): Promise<BoardCard[]> {
  const rows = await sql<BoardCard[]>`
    select
      t.id,
      t.number,
      t.title,
      t.status,
      case
        when t.assignee_agent_id is not null then 'agent'
        when t.assignee_user_id is not null then 'human'
      end as "assigneeKind",
      coalesce(a.name, m.display_name) as "assigneeName",
      case
        when a.id is null then null
        when pending.id is not null and pending.kind = 'complete_task' then 'מבקש לסגור'
        when approved.id is not null then 'אושר ע״י ' || decider.display_name
        when a.status = 'running' and subs.n > 0 then 'רץ · ' || subs.n || ' סוכני משנה'
        when a.status = 'running' then 'רץ'
        when a.status = 'idle' then 'מחכה להתחלה'
      end as chip,
      (
        -- The same cases as the "רץ" chips above: lime marks a live run.
        a.status = 'running'
        and pending.kind is distinct from 'complete_task'
        and approved.id is null
      ) is true as "chipAi",
      to_char(runs.cost, 'FM9990.00') as "costUsd",
      t.position,
      coalesce(
        t.assignee_user_id = ${userId}::uuid or a.created_by = ${userId}::uuid,
        false
      ) as mine
    from public.tasks t
    left join public.agents a on a.id = t.assignee_agent_id
    left join public.members m
      on m.user_id = t.assignee_user_id and m.workspace_id = t.workspace_id
    left join lateral (
      select count(*)::int as n from public.agents s where s.parent_agent_id = a.id
    ) subs on true
    left join lateral (
      select sum(r.cost_usd) as cost from public.agent_runs r where r.task_id = t.id
    ) runs on true
    left join lateral (
      select p.id, p.kind from public.approvals p
      where p.task_id = t.id and p.status = 'pending'
      order by p.created_at desc limit 1
    ) pending on true
    left join lateral (
      select p.id, p.decided_by from public.approvals p
      where p.task_id = t.id and p.status = 'approved' and p.kind = 'complete_task'
      order by p.decided_at desc limit 1
    ) approved on true
    left join public.members decider
      on decider.user_id = approved.decided_by and decider.workspace_id = t.workspace_id
    where t.project_id = ${projectId} and t.parent_task_id is null
    order by
      array_position(
        array['todo', 'in_progress', 'awaiting_approval', 'done']::public.task_status[],
        t.status
      ),
      t.position,
      t.number
  `;
  return [...rows];
}

/** Plain-text rendering of the board, one column per block. */
export function formatBoard(cards: BoardCard[]): string {
  return BOARD_COLUMNS.map(({ status, label }) => {
    const column = cards.filter((c) => c.status === status);
    const lines = column.map((c) => {
      const who =
        c.assigneeKind === "agent"
          ? `[AI ${c.assigneeName}]`
          : c.assigneeName
            ? `(${c.assigneeName})`
            : "";
      const extras = [c.chip, c.costUsd && `$${c.costUsd}`]
        .filter(Boolean)
        .join(" · ");
      return `  #${c.number} ${c.title} ${who}${extras ? ` | ${extras}` : ""}`;
    });
    return [`${label} ${column.length}`, ...lines].join("\n");
  }).join("\n\n");
}

type Sql = postgres.Sql | postgres.TransactionSql;

export type BoardData = {
  workspace: { name: string };
  project: { id: string; name: string };
  /** Owners, admins and members may move and add cards; viewers may not. */
  canEdit: boolean;
  cards: BoardCard[];
};

/**
 * Everything the board page (screen 05) shows for one project. Returns null
 * when the project does not exist or the user may not see it (RLS).
 */
export async function loadBoardPage(
  sql: Sql,
  userId: string,
  projectId: string,
): Promise<BoardData | null> {
  const [project] = await sql<
    { id: string; name: string; workspaceName: string; role: string | null }[]
  >`
    select p.id, p.name, w.name as "workspaceName", m.role
    from public.projects p
    join public.workspaces w on w.id = p.workspace_id
    left join public.members m
      on m.workspace_id = p.workspace_id and m.user_id = ${userId}
    where p.id = ${projectId}
  `;
  if (!project) return null;
  return {
    workspace: { name: project.workspaceName },
    project: { id: project.id, name: project.name },
    canEdit: project.role !== null && project.role !== "viewer",
    cards: await loadBoard(sql, projectId, userId),
  };
}

export type MoveResult = { status: "ok" } | { status: "not_found" };

/**
 * Moves a card to `status` and renumbers that column in the order `orderedIds`
 * gives (the moved card included). Ids that are not top-level cards of the
 * card's project are ignored. Under RLS a viewer updates nothing: "not_found".
 */
export async function moveTask(
  sql: Sql,
  taskId: string,
  status: Task["status"],
  orderedIds: string[],
): Promise<MoveResult> {
  const moved = await sql<{ projectId: string }[]>`
    update public.tasks
    set status = ${status}, updated_at = now()
    where id = ${taskId} and parent_task_id is null
    returning project_id as "projectId"
  `;
  if (moved.length === 0) return { status: "not_found" };
  const ids = orderedIds.includes(taskId)
    ? orderedIds
    : [...orderedIds, taskId];
  await sql`
    update public.tasks t
    set position = o.ord::int
    from unnest(${ids}::uuid[]) with ordinality as o(id, ord)
    where t.id = o.id
      and t.project_id = ${moved[0]!.projectId}
      and t.parent_task_id is null
      and t.status = ${status}
      and t.position is distinct from o.ord::int
  `;
  return { status: "ok" };
}

/**
 * Adds a card at the end of a column, with the workspace's next task number.
 * Returns null when the user may not write to the project (RLS).
 */
export async function createTask(
  sql: Sql,
  userId: string,
  projectId: string,
  title: string,
  status: Task["status"],
): Promise<{ id: string; number: number } | null> {
  const [project] = await sql<{ workspaceId: string }[]>`
    select workspace_id as "workspaceId" from public.projects where id = ${projectId}
  `;
  if (!project) return null;
  // Numbers are unique per workspace; serialise concurrent adds.
  await sql`select pg_advisory_xact_lock(hashtext(${project.workspaceId}))`;
  const [row] = await sql<{ id: string; number: number }[]>`
    insert into public.tasks
      (workspace_id, project_id, number, title, status, position, created_by)
    select
      ${project.workspaceId}, ${projectId},
      coalesce((select max(number) from public.tasks where workspace_id = ${project.workspaceId}), 0) + 1,
      ${title}, ${status},
      coalesce((
        select max(position) from public.tasks
        where project_id = ${projectId} and status = ${status} and parent_task_id is null
      ), 0) + 1,
      ${userId}
    returning id, number
  `;
  return row ?? null;
}
