import type { AgentRun } from "@/db/schema";
import type { Sql } from "./sql";

/**
 * Starting, stopping and deciding on agent runs (issue #13). These functions
 * only write rows; they return the Inngest events to send once the
 * transaction has committed (see `lib/agents/service.ts`, which does both).
 * Pass a connection under RLS (`asUser`) when a person acts, so the database
 * checks they may; the engine itself uses the service connection.
 */

export type RunTrigger = "manual" | "assigned" | "status_changed" | "spawned";

export type CreatedRun = { runId: string; runNumber: number };

/** Statuses in which an agent already has a run going. */
const LIVE: AgentRun["status"][] = ["queued", "running", "awaiting_approval"];

/**
 * Queues a new run of an agent. Its budget is the agent's budget, capped by the
 * workspace's max per run. Returns null when the agent does not exist (or RLS
 * hides it) or already has a live run.
 */
export async function createRun(
  sql: Sql,
  {
    agentId,
    trigger,
    userId,
  }: { agentId: string; trigger: RunTrigger; userId: string | null },
): Promise<CreatedRun | null> {
  const [agent] = await sql<
    {
      workspaceId: string;
      taskId: string;
      rootTaskId: string;
      budget: number;
      live: boolean;
      next: number;
    }[]
  >`
    select
      a.workspace_id as "workspaceId",
      a.task_id as "taskId",
      coalesce(t.parent_task_id, t.id) as "rootTaskId",
      least(a.budget_usd, w.max_run_budget_usd)::float8 as budget,
      exists (
        select 1 from public.agent_runs r
        where r.agent_id = a.id and r.status = any(${LIVE}::public.run_status[])
      ) as live,
      coalesce((select max(run_number) from public.agent_runs r where r.agent_id = a.id), 0)::int + 1 as next
    from public.agents a
    join public.tasks t on t.id = a.task_id
    join public.workspaces w on w.id = a.workspace_id
    where a.id = ${agentId}
  `;
  if (!agent || agent.live) return null;

  const [run] = await sql<{ id: string }[]>`
    insert into public.agent_runs
      (workspace_id, task_id, agent_id, run_number, status, budget_usd, trigger, created_by)
    values (${agent.workspaceId}, ${agent.rootTaskId}, ${agentId}, ${agent.next},
      'queued', ${agent.budget}, ${trigger}, ${userId})
    returning id
  `;
  await sql`update public.agents set status = 'idle' where id = ${agentId}`;
  return { runId: run!.id, runNumber: agent.next };
}

/**
 * Trigger "assigned": an agent was just assigned to a task. Starts its first
 * run unless it already has a live one.
 */
export async function runOnAssigned(
  sql: Sql,
  taskId: string,
  userId: string | null,
): Promise<CreatedRun | null> {
  const [t] = await sql<{ agentId: string | null }[]>`
    select assignee_agent_id as "agentId" from public.tasks where id = ${taskId}
  `;
  if (!t?.agentId) return null;
  return createRun(sql, { agentId: t.agentId, trigger: "assigned", userId });
}

/**
 * Trigger "status_changed": a task assigned to an agent moved to "in_progress"
 * (e.g. dragged on the board). Starts a run unless one is live or the agent
 * finished.
 */
export async function runOnStatusChanged(
  sql: Sql,
  taskId: string,
  userId: string | null,
): Promise<CreatedRun | null> {
  const [t] = await sql<
    { agentId: string | null; status: string; agentStatus: string | null }[]
  >`
    select t.assignee_agent_id as "agentId", t.status, a.status as "agentStatus"
    from public.tasks t left join public.agents a on a.id = t.assignee_agent_id
    where t.id = ${taskId}
  `;
  if (!t?.agentId || t.status !== "in_progress") return null;
  if (t.agentStatus !== "idle" && t.agentStatus !== "stopped") return null;
  return createRun(sql, {
    agentId: t.agentId,
    trigger: "status_changed",
    userId,
  });
}

/** Stops a live run. Returns false when there is nothing to stop. */
export async function stopRunRow(sql: Sql, runId: string): Promise<boolean> {
  const [row] = await sql<{ agentId: string }[]>`
    update public.agent_runs set
      status = 'stopped',
      error = coalesce(error, 'stopped_by_user'),
      finished_at = now()
    where id = ${runId} and status = any(${LIVE}::public.run_status[])
    returning agent_id as "agentId"
  `;
  if (!row) return false;
  await sql`update public.agents set status = 'stopped' where id = ${row.agentId}`;
  await sql`
    insert into public.run_steps (workspace_id, run_id, seq, kind, content)
    select workspace_id, id,
      coalesce((select max(seq) from public.run_steps s where s.run_id = r.id), 0) + 1,
      'result', 'הריצה נעצרה ידנית'
    from public.agent_runs r where r.id = ${runId}
  `;
  return true;
}

export type Decision = "approved" | "rejected";

/**
 * Saves a person's decision on a pending approval. Returns the run to resume,
 * or null when the approval is not pending (or RLS hides it).
 */
export async function decideApprovalRow(
  sql: Sql,
  {
    approvalId,
    decision,
    note,
    userId,
  }: {
    approvalId: string;
    decision: Decision;
    note?: string | null;
    userId: string;
  },
): Promise<{ runId: string | null } | null> {
  const [row] = await sql<{ runId: string | null }[]>`
    update public.approvals set
      status = ${decision},
      note = ${note ?? null},
      decided_by = ${userId},
      decided_at = now()
    where id = ${approvalId} and status = 'pending'
    returning run_id as "runId"
  `;
  return row ?? null;
}
