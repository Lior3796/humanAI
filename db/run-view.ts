import type postgres from "postgres";

import type { AgentRun, RunStep } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type RunViewStep = {
  id: string;
  seq: number;
  kind: RunStep["kind"];
  toolName: string | null;
  content: string;
  atMs: number;
};

export type RunViewSubagent = {
  runId: string;
  agentName: string;
  status: AgentRun["status"];
};

export type RunViewData = {
  run: {
    id: string;
    number: number;
    status: AgentRun["status"];
    /** Why it failed or stopped, e.g. "budget_exhausted". */
    error: string | null;
    agentId: string;
    agentName: string;
    /** The root task; every run in this run's tree has it as task_id. */
    taskId: string;
    taskNumber: number;
    taskTitle: string;
    /** This run plus every sub-agent run under it. */
    costUsd: number;
    inputTokens: number;
    outputTokens: number;
    budgetUsd: number;
  };
  /** The run's log, in order. */
  steps: RunViewStep[];
  /** Runs this run spawned (one level down). */
  subagents: RunViewSubagent[];
  /** Files this run saved. */
  artifacts: { id: string; name: string }[];
  /** The approval the run waits for, if any. */
  pendingApprovalId: string | null;
  /** Owners, admins and members may stop, continue and rerun; viewers may not. */
  canControl: boolean;
};

/**
 * Loads the run page (screen 09) for one run. Returns null when the run does
 * not exist or RLS hides it. Runs with whatever role the connection has (see
 * `lib/db/as-user.ts`).
 */
export async function loadRunView(
  sql: Sql,
  userId: string,
  runId: string,
): Promise<RunViewData | null> {
  const [run] = await sql<(RunViewData["run"] & { workspaceId: string })[]>`
    with recursive tree as (
      select r.id from public.agent_runs r where r.id = ${runId}
      union all
      select c.id from public.agent_runs c join tree on c.parent_run_id = tree.id
    )
    select
      r.id,
      r.run_number as number,
      r.status,
      r.error,
      r.workspace_id as "workspaceId",
      a.id as "agentId",
      a.name as "agentName",
      t.id as "taskId",
      t.number as "taskNumber",
      t.title as "taskTitle",
      (select coalesce(sum(x.cost_usd), 0)::float8 from public.agent_runs x where x.id in (select id from tree)) as "costUsd",
      (select coalesce(sum(x.input_tokens), 0)::int from public.agent_runs x where x.id in (select id from tree)) as "inputTokens",
      (select coalesce(sum(x.output_tokens), 0)::int from public.agent_runs x where x.id in (select id from tree)) as "outputTokens",
      r.budget_usd::float8 as "budgetUsd"
    from public.agent_runs r
    join public.agents a on a.id = r.agent_id
    join public.tasks t on t.id = r.task_id
    where r.id = ${runId}
  `;
  if (!run) return null;
  const { workspaceId, ...runFields } = run;

  const [steps, subagents, artifacts, [pending], [me]] = await Promise.all([
    sql<RunViewStep[]>`
      select
        s.id,
        s.seq,
        s.kind,
        s.tool_name as "toolName",
        s.content,
        (extract(epoch from s.created_at) * 1000)::float8 as "atMs"
      from public.run_steps s
      where s.run_id = ${runId}
      order by s.seq
    `,
    sql<RunViewSubagent[]>`
      select c.id as "runId", a.name as "agentName", c.status
      from public.agent_runs c
      join public.agents a on a.id = c.agent_id
      where c.parent_run_id = ${runId}
      order by c.created_at, a.name
    `,
    sql<{ id: string; name: string }[]>`
      select ar.id, ar.name
      from public.artifacts ar
      where ar.run_id = ${runId}
      order by ar.created_at, ar.name
    `,
    sql<{ id: string }[]>`
      select p.id from public.approvals p
      where p.run_id = ${runId} and p.status = 'pending'
      order by p.created_at desc
      limit 1
    `,
    sql<{ role: string }[]>`
      select m.role from public.members m
      where m.user_id = ${userId} and m.workspace_id = ${workspaceId}
    `,
  ]);

  return {
    run: runFields,
    steps: [...steps],
    subagents: [...subagents],
    artifacts: [...artifacts],
    pendingApprovalId: pending?.id ?? null,
    canControl: !!me && me.role !== "viewer",
  };
}
