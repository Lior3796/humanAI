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
  number: number;
  title: string;
  status: Task["status"];
  /** "human" shows a circle with the initial, "agent" a lime "AI" square. */
  assigneeKind: "human" | "agent" | null;
  assigneeName: string | null;
  /** The chip on the card, e.g. "רץ · 3 סוכני משנה", or null. */
  chip: string | null;
  /** Sum of all agent runs on the task (sub-agents included), or null. */
  costUsd: string | null;
};

/**
 * Loads the top-level cards of a project's board with the same data screen 05
 * shows: assignee, agent chip and AI cost. Runs with whatever role the
 * connection has, so under RLS it only returns what the user may see.
 */
export async function loadBoard(
  sql: postgres.Sql | postgres.TransactionSql,
  projectId: string,
): Promise<BoardCard[]> {
  return sql<BoardCard[]>`
    select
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
      to_char(runs.cost, 'FM9990.00') as "costUsd"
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
      t.position
  `;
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
