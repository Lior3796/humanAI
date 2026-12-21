import type postgres from "postgres";

import type { Agent, Approval, Task } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type DashboardTask = {
  number: number;
  title: string;
  status: Task["status"];
  /** "YYYY-MM-DD", or null when the task has no due date. */
  dueDate: string | null;
  assigneeKind: "human" | "agent" | null;
  assigneeName: string | null;
  /** Status of the assigned agent, when an agent does the task. */
  agentStatus: Agent["status"] | null;
};

export type DashboardApproval = {
  id: string;
  kind: Approval["kind"];
  summary: string;
  agentName: string;
  taskNumber: number;
  taskTitle: string;
  /** e.g. "1.92" */
  costUsd: string;
  createdAtMs: number;
};

export type DashboardActivity = {
  id: string;
  kind: "artifact_saved" | "approval_requested" | "approval_decided";
  atMs: number;
  actorKind: "human" | "agent";
  actorName: string;
  taskNumber: number;
  /** Artifact file name, for "artifact_saved". */
  artifactName: string | null;
  approvalKind: Approval["kind"] | null;
  /** "approved" or "rejected", for "approval_decided". */
  decision: Approval["status"] | null;
};

export type DashboardData = {
  user: { displayName: string };
  workspace: { name: string; monthlyBudgetUsd: number };
  /** The database clock, so relative times render the same on server and client. */
  nowMs: number;
  /** The database's current date, "YYYY-MM-DD". */
  today: string;
  /** Open top-level tasks the user is responsible for, soonest due first. */
  myTasks: DashboardTask[];
  /** My tasks due today. */
  myTasksDueToday: number;
  /** Top-level agents that are not finished (idle, running, awaiting approval). */
  activeAgents: number;
  /** Top-level agents that are running now. */
  runningAgents: number;
  /** Pending approvals in the workspace, newest first. */
  pendingApprovals: DashboardApproval[];
  /** Sum of agent run costs this calendar month. */
  monthCostUsd: number;
  /** Latest things people and agents did, newest first. */
  activity: DashboardActivity[];
};

/**
 * Loads everything the dashboard (screen 03) shows for one user, in the user's
 * first workspace. Returns null when the user has no workspace.
 *
 * Runs with whatever role the connection has, so under RLS (see
 * `lib/dashboard/load.ts`) it only reads what the user may see.
 *
 * "My tasks" are open top-level tasks assigned to the user, or to an agent the
 * user created.
 */
export async function loadDashboard(
  sql: Sql,
  userId: string,
  { activityLimit = 3 }: { activityLimit?: number } = {},
): Promise<DashboardData | null> {
  const [me] = await sql<
    {
      workspaceId: string;
      displayName: string;
      workspaceName: string;
      monthlyBudgetUsd: number;
      nowMs: number;
      today: string;
    }[]
  >`
    select
      m.workspace_id as "workspaceId",
      m.display_name as "displayName",
      w.name as "workspaceName",
      w.monthly_budget_usd::float8 as "monthlyBudgetUsd",
      (extract(epoch from now()) * 1000)::float8 as "nowMs",
      current_date::text as today
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = ${userId}
    order by m.created_at, m.id
    limit 1
  `;
  if (!me) return null;
  const ws = me.workspaceId;

  const [myTasks, [agents], pendingApprovals, [cost], activity] =
    await Promise.all([
      sql<DashboardTask[]>`
        select
          t.number,
          t.title,
          t.status,
          t.due_date::text as "dueDate",
          case
            when t.assignee_agent_id is not null then 'agent'
            when t.assignee_user_id is not null then 'human'
          end as "assigneeKind",
          coalesce(a.name, m.display_name) as "assigneeName",
          a.status as "agentStatus"
        from public.tasks t
        left join public.agents a on a.id = t.assignee_agent_id
        left join public.members m
          on m.user_id = t.assignee_user_id and m.workspace_id = t.workspace_id
        where t.workspace_id = ${ws}
          and t.parent_task_id is null
          and t.status <> 'done'
          and (t.assignee_user_id = ${userId} or a.created_by = ${userId})
        order by t.due_date asc nulls last, t.number
      `,
      sql<{ active: number; running: number }[]>`
        select
          count(*) filter (where status in ('idle', 'running', 'awaiting_approval'))::int as active,
          count(*) filter (where status = 'running')::int as running
        from public.agents
        where workspace_id = ${ws} and parent_agent_id is null
      `,
      sql<DashboardApproval[]>`
        select
          p.id,
          p.kind,
          p.summary,
          a.name as "agentName",
          t.number as "taskNumber",
          t.title as "taskTitle",
          to_char(p.cost_usd, 'FM999990.00') as "costUsd",
          (extract(epoch from p.created_at) * 1000)::float8 as "createdAtMs"
        from public.approvals p
        join public.agents a on a.id = p.agent_id
        join public.tasks t on t.id = p.task_id
        where p.workspace_id = ${ws} and p.status = 'pending'
        order by p.created_at desc, p.id
      `,
      sql<{ usd: number }[]>`
        select coalesce(sum(cost_usd), 0)::float8 as usd
        from public.agent_runs
        where workspace_id = ${ws}
          and created_at >= date_trunc('month', now())
      `,
      sql<DashboardActivity[]>`
        select
          e.id,
          e.kind,
          (extract(epoch from e.at) * 1000)::float8 as "atMs",
          e."actorKind",
          e."actorName",
          e."taskNumber",
          e."artifactName",
          e."approvalKind",
          e.decision
        from (
          select
            'artifact:' || ar.id as id,
            'artifact_saved' as kind,
            ar.created_at as at,
            case when ag.id is null then 'human' else 'agent' end as "actorKind",
            coalesce(ag.name, creator.display_name, '') as "actorName",
            t.number as "taskNumber",
            ar.name as "artifactName",
            null::public.approval_kind as "approvalKind",
            null::public.approval_status as decision
          from public.artifacts ar
          join public.tasks t on t.id = ar.task_id
          left join public.agent_runs r on r.id = ar.run_id
          left join public.agents ag on ag.id = r.agent_id
          left join public.members creator
            on creator.user_id = ar.created_by and creator.workspace_id = ar.workspace_id
          where ar.workspace_id = ${ws}

          union all

          select
            'requested:' || p.id,
            'approval_requested',
            p.created_at,
            'agent',
            a.name,
            t.number,
            null,
            p.kind,
            null
          from public.approvals p
          join public.agents a on a.id = p.agent_id
          join public.tasks t on t.id = p.task_id
          where p.workspace_id = ${ws}

          union all

          select
            'decided:' || p.id,
            'approval_decided',
            p.decided_at,
            'human',
            coalesce(d.display_name, ''),
            t.number,
            null,
            p.kind,
            p.status
          from public.approvals p
          join public.tasks t on t.id = p.task_id
          left join public.members d
            on d.user_id = p.decided_by and d.workspace_id = p.workspace_id
          where p.workspace_id = ${ws} and p.status <> 'pending'
        ) e
        where e.at <= now()
        order by e.at desc, e.id
        limit ${activityLimit}
      `,
    ]);

  const myTasksDueToday = myTasks.filter((t) => t.dueDate === me.today).length;

  return {
    user: { displayName: me.displayName },
    workspace: {
      name: me.workspaceName,
      monthlyBudgetUsd: me.monthlyBudgetUsd,
    },
    nowMs: me.nowMs,
    today: me.today,
    myTasks: [...myTasks],
    myTasksDueToday,
    activeAgents: agents?.active ?? 0,
    runningAgents: agents?.running ?? 0,
    pendingApprovals: [...pendingApprovals],
    monthCostUsd: cost?.usd ?? 0,
    activity: [...activity],
  };
}
