import type postgres from "postgres";

import { loadBoard, type BoardCard } from "./board";
import type { Agent, Task } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type Assignee = { kind: "human" | "agent"; id: string; name: string };

export type TaskAgent = {
  id: string;
  name: string;
  /** OpenRouter model label, e.g. "Claude Sonnet". */
  model: string;
  budgetUsd: number;
  approvalPolicy: Agent["approvalPolicy"];
  status: Agent["status"];
  /** Direct sub-agents (screen 05 counts them the same way). */
  subAgents: number;
  /** Log steps of every run on the task. */
  steps: number;
  /** All runs on the task, sub-agents included. */
  costUsd: number;
  /** The main agent's latest run, for "לצפייה בריצה". */
  runId: string | null;
};

export type SubTask = {
  number: number;
  title: string;
  status: Task["status"];
  assigneeKind: "human" | "agent" | null;
  assigneeName: string | null;
};

export type TaskComment = {
  id: string;
  authorKind: "human" | "agent";
  authorName: string;
  body: string;
  /** "09:12" today, "18.12 09:12" on other days (database time zone). */
  time: string;
};

export type TaskDetail = {
  /** The database's current date, "YYYY-MM-DD", for "היום" / "מחר". */
  today: string;
  /** Owners, admins and members edit; viewers only read. */
  canEdit: boolean;
  task: {
    id: string;
    number: number;
    title: string;
    description: string | null;
    status: Task["status"];
    priority: Task["priority"];
    /** "YYYY-MM-DD" or null. */
    dueDate: string | null;
    projectId: string;
    projectName: string;
    assignee: Assignee | null;
  };
  /** The other cards in the task's board column (the faded column on screen 07). */
  peers: BoardCard[];
  /** The agent that works on the task, or null. */
  agent: TaskAgent | null;
  subtasks: SubTask[];
  artifacts: { id: string; name: string }[];
  /** Oldest first. */
  comments: TaskComment[];
  /** Who the task can be given to: workspace members, then the task's agents. */
  assignees: Assignee[];
};

type Membership = { workspaceId: string; role: string };

async function membership(
  sql: Sql,
  userId: string,
): Promise<Membership | undefined> {
  const [me] = await sql<Membership[]>`
    select workspace_id as "workspaceId", role
    from public.members
    where user_id = ${userId}
    order by created_at, id
    limit 1
  `;
  return me;
}

async function findTask(sql: Sql, workspaceId: string, number: number) {
  const [task] = await sql<{ id: string; projectId: string }[]>`
    select id, project_id as "projectId"
    from public.tasks
    where workspace_id = ${workspaceId} and number = ${number}
  `;
  return task;
}

/**
 * Loads one task (screen 07) by its number, in the user's first workspace.
 * Returns null when the user has no workspace or the task does not exist.
 * Runs under the caller's role, so RLS limits it to what the user may see.
 */
export async function loadTaskDetail(
  sql: Sql,
  userId: string,
  number: number,
): Promise<TaskDetail | null> {
  const me = await membership(sql, userId);
  if (!me) return null;

  const [task] = await sql<
    (TaskDetail["task"] & {
      assigneeKind: "human" | "agent" | null;
      assigneeId: string | null;
      assigneeName: string | null;
      today: string;
    })[]
  >`
    select
      t.id,
      t.number,
      t.title,
      t.description,
      t.status,
      t.priority,
      t.due_date::text as "dueDate",
      t.project_id as "projectId",
      p.name as "projectName",
      case
        when t.assignee_agent_id is not null then 'agent'
        when t.assignee_user_id is not null then 'human'
      end as "assigneeKind",
      coalesce(t.assignee_agent_id, t.assignee_user_id) as "assigneeId",
      coalesce(a.name, m.display_name) as "assigneeName",
      current_date::text as today
    from public.tasks t
    join public.projects p on p.id = t.project_id
    left join public.agents a on a.id = t.assignee_agent_id
    left join public.members m
      on m.user_id = t.assignee_user_id and m.workspace_id = t.workspace_id
    where t.workspace_id = ${me.workspaceId} and t.number = ${number}
  `;
  if (!task) return null;

  const [board, [agent], subtasks, artifacts, comments, assignees] =
    await Promise.all([
      loadBoard(sql, task.projectId),
      sql<TaskAgent[]>`
        select
          a.id,
          a.name,
          a.model,
          a.budget_usd::float8 as "budgetUsd",
          a.approval_policy as "approvalPolicy",
          a.status,
          (select count(*)::int from public.agents s where s.parent_agent_id = a.id) as "subAgents",
          (
            select count(*)::int
            from public.run_steps s
            join public.agent_runs r on r.id = s.run_id
            where r.task_id = a.task_id
          ) as steps,
          (
            select coalesce(sum(r.cost_usd), 0)::float8
            from public.agent_runs r
            where r.task_id = a.task_id
          ) as "costUsd",
          (
            select r.id from public.agent_runs r
            where r.agent_id = a.id
            order by r.run_number desc
            limit 1
          ) as "runId"
        from public.agents a
        join public.tasks t on t.id = ${task.id}
        where a.task_id = t.id and a.parent_agent_id is null
        order by (a.id = t.assignee_agent_id) desc, a.created_at desc
        limit 1
      `,
      sql<SubTask[]>`
        select
          t.number,
          t.title,
          t.status,
          case
            when t.assignee_agent_id is not null then 'agent'
            when t.assignee_user_id is not null then 'human'
          end as "assigneeKind",
          coalesce(a.name, m.display_name) as "assigneeName"
        from public.tasks t
        left join public.agents a on a.id = t.assignee_agent_id
        left join public.members m
          on m.user_id = t.assignee_user_id and m.workspace_id = t.workspace_id
        where t.parent_task_id = ${task.id}
        order by t.position, t.number
      `,
      sql<{ id: string; name: string }[]>`
        select id, name from public.artifacts
        where task_id = ${task.id}
        order by created_at, name
      `,
      sql<TaskComment[]>`
        select
          c.id,
          case when c.author_agent_id is null then 'human' else 'agent' end as "authorKind",
          coalesce(a.name, m.display_name, '') as "authorName",
          c.body,
          case
            when c.created_at::date = current_date then to_char(c.created_at, 'HH24:MI')
            else to_char(c.created_at, 'DD.MM HH24:MI')
          end as time
        from public.comments c
        left join public.agents a on a.id = c.author_agent_id
        left join public.members m
          on m.user_id = c.author_user_id and m.workspace_id = c.workspace_id
        where c.task_id = ${task.id}
        order by c.created_at, c.id
      `,
      sql<Assignee[]>`
        select kind, id, name from (
          select 0 as ord, 'human' as kind, m.user_id as id, m.display_name as name, m.created_at
          from public.members m
          where m.workspace_id = ${me.workspaceId}
          union all
          select 1, 'agent', a.id, a.name, a.created_at
          from public.agents a
          where a.task_id = ${task.id} and a.parent_agent_id is null
        ) x
        order by ord, name, id
      `,
    ]);

  const { assigneeKind, assigneeId, assigneeName, today, ...rest } = task;
  return {
    today,
    canEdit: me.role !== "viewer",
    task: {
      ...rest,
      assignee:
        assigneeKind && assigneeId
          ? { kind: assigneeKind, id: assigneeId, name: assigneeName ?? "" }
          : null,
    },
    peers: board.filter(
      (c) => c.status === task.status && c.number !== task.number,
    ),
    agent: agent ?? null,
    subtasks: [...subtasks],
    artifacts: [...artifacts],
    comments: [...comments],
    assignees: [...assignees],
  };
}

/** Fields screen 07 edits inline. `undefined` leaves a field as it is. */
export type TaskPatch = {
  title?: string;
  description?: string | null;
  status?: Task["status"];
  priority?: Task["priority"];
  dueDate?: string | null;
  assignee?: { kind: "human" | "agent"; id: string } | null;
};

export type MutationResult =
  { status: "ok" } | { status: "not_found" | "forbidden" | "invalid" };

/** Updates a task found by number. Viewers get "forbidden" (RLS too). */
export async function updateTask(
  sql: Sql,
  userId: string,
  number: number,
  patch: TaskPatch,
): Promise<MutationResult> {
  const me = await membership(sql, userId);
  if (!me) return { status: "not_found" };
  const task = await findTask(sql, me.workspaceId, number);
  if (!task) return { status: "not_found" };
  if (me.role === "viewer") return { status: "forbidden" };

  const values: Record<string, unknown> = {};
  if (patch.title !== undefined) values.title = patch.title;
  if (patch.description !== undefined) values.description = patch.description;
  if (patch.status !== undefined) values.status = patch.status;
  if (patch.priority !== undefined) values.priority = patch.priority;
  if (patch.dueDate !== undefined) values.due_date = patch.dueDate;
  if (patch.assignee !== undefined) {
    const a = patch.assignee;
    if (a?.kind === "human") {
      const [ok] = await sql`
        select 1 from public.members
        where workspace_id = ${me.workspaceId} and user_id = ${a.id}
      `;
      if (!ok) return { status: "invalid" };
    } else if (a?.kind === "agent") {
      const [ok] = await sql`
        select 1 from public.agents
        where workspace_id = ${me.workspaceId} and id = ${a.id}
      `;
      if (!ok) return { status: "invalid" };
    }
    values.assignee_user_id = a?.kind === "human" ? a.id : null;
    values.assignee_agent_id = a?.kind === "agent" ? a.id : null;
  }
  if (Object.keys(values).length === 0) return { status: "invalid" };

  const rows = await sql`
    update public.tasks
    set ${sql(values)}, updated_at = now()
    where id = ${task.id}
    returning id
  `;
  return rows.length === 1 ? { status: "ok" } : { status: "forbidden" };
}

/** Adds a comment by the user to a task found by number. */
export async function addComment(
  sql: Sql,
  userId: string,
  number: number,
  body: string,
): Promise<MutationResult> {
  const me = await membership(sql, userId);
  if (!me) return { status: "not_found" };
  const task = await findTask(sql, me.workspaceId, number);
  if (!task) return { status: "not_found" };
  if (me.role === "viewer") return { status: "forbidden" };

  await sql`
    insert into public.comments (workspace_id, task_id, author_user_id, body)
    values (${me.workspaceId}, ${task.id}, ${userId}, ${body})
  `;
  return { status: "ok" };
}

/**
 * "עצירה": marks the task's agents (and their sub-agents) stopped and ends
 * their open runs. The agent engine (#13) must check these statuses.
 */
export async function stopTaskAgents(
  sql: Sql,
  userId: string,
  number: number,
): Promise<MutationResult> {
  const me = await membership(sql, userId);
  if (!me) return { status: "not_found" };
  const task = await findTask(sql, me.workspaceId, number);
  if (!task) return { status: "not_found" };
  if (me.role === "viewer") return { status: "forbidden" };

  await sql`
    with recursive tree as (
      select id from public.agents
      where task_id = ${task.id} and parent_agent_id is null
      union all
      select a.id from public.agents a join tree on a.parent_agent_id = tree.id
    ),
    stopped as (
      update public.agents set status = 'stopped'
      where id in (select id from tree)
        and status in ('idle', 'running', 'awaiting_approval')
      returning id
    )
    update public.agent_runs set status = 'stopped', finished_at = now()
    where agent_id in (select id from tree)
      and status in ('queued', 'running', 'awaiting_approval')
  `;
  return { status: "ok" };
}
