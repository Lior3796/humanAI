import type postgres from "postgres";
import { runOnAssigned } from "@/lib/agents/runs";
import {
  limitError,
  TEMPLATE_DEFAULTS,
  type CreateAgentInput,
  type WorkspaceLimits,
} from "@/lib/agents/wizard";

type Sql = postgres.Sql | postgres.TransactionSql;

export type AgentFormData = {
  task: { id: string; number: number; title: string };
  limits: WorkspaceLimits;
  /** Owners, admins and members may add an agent; viewers may not. */
  canEdit: boolean;
  /** The task already has an agent assigned (the wizard adds only the first). */
  hasAgent: boolean;
};

type TaskRow = {
  id: string;
  number: number;
  title: string;
  workspaceId: string;
  role: string;
  maxRunBudgetUsd: number;
  maxAgentDepth: number;
  hasAgent: boolean;
};

/** The task by its number, in the first workspace of the user that has it. */
async function findTask(
  sql: Sql,
  userId: string,
  number: number,
): Promise<TaskRow | undefined> {
  const [row] = await sql<TaskRow[]>`
    select
      t.id,
      t.number,
      t.title,
      t.workspace_id as "workspaceId",
      m.role,
      w.max_run_budget_usd::float8 as "maxRunBudgetUsd",
      w.max_agent_depth as "maxAgentDepth",
      (t.assignee_agent_id is not null) as "hasAgent"
    from public.tasks t
    join public.members m on m.workspace_id = t.workspace_id and m.user_id = ${userId}
    join public.workspaces w on w.id = t.workspace_id
    where t.number = ${number}
    order by m.created_at, m.id
    limit 1
  `;
  return row;
}

/**
 * What the "new agent" wizard (screen 08) needs for one task: its title, the
 * workspace's limits and whether the user may add an agent. Null when the
 * user cannot see the task. Runs under RLS (see `lib/db/as-user.ts`).
 */
export async function loadAgentForm(
  sql: Sql,
  userId: string,
  number: number,
): Promise<AgentFormData | null> {
  const t = await findTask(sql, userId, number);
  if (!t) return null;
  return {
    task: { id: t.id, number: t.number, title: t.title },
    limits: {
      maxRunBudgetUsd: t.maxRunBudgetUsd,
      maxAgentDepth: t.maxAgentDepth,
    },
    canEdit: t.role !== "viewer",
    hasAgent: t.hasAgent,
  };
}

export type CreateAgentResult =
  | { status: "ok"; agentId: string; runId: string; runNumber: number }
  | { status: "not_found" | "forbidden" | "has_agent" }
  | { status: "over_limit"; field: "budget" | "depth" };

/**
 * "צור והפעל סוכן": creates the task's agent from the wizard's input, assigns
 * it to the task and queues its first run (trigger "assigned"), all in the
 * caller's transaction. The caller sends the engine's Inngest event after it
 * commits (`lib/agents/create.ts`).
 *
 * The budget and depth must fit the workspace's limits; viewers are refused
 * here and by RLS.
 */
export async function createAgentForTask(
  sql: Sql,
  userId: string,
  number: number,
  input: CreateAgentInput,
): Promise<CreateAgentResult> {
  const t = await findTask(sql, userId, number);
  if (!t) return { status: "not_found" };
  if (t.role === "viewer") return { status: "forbidden" };
  if (t.hasAgent) return { status: "has_agent" };
  const over = limitError(input, t);
  if (over) return { status: "over_limit", field: over };

  const [agent] = await sql<{ id: string }[]>`
    insert into public.agents (
      workspace_id, task_id, name, template, model, instructions, tools,
      approval_policy, budget_usd, depth, max_depth, status, created_by
    ) values (
      ${t.workspaceId}, ${t.id}, ${TEMPLATE_DEFAULTS[input.template].name},
      ${input.template}, ${input.model}, ${input.instructions || null},
      ${input.tools}::text[], ${input.approvalPolicy}, ${input.budgetUsd},
      0, ${input.maxDepth}, 'idle', ${userId}
    )
    returning id
  `;
  // A task is done by a person or by an agent, never both.
  await sql`
    update public.tasks
    set assignee_agent_id = ${agent!.id}, assignee_user_id = null, updated_at = now()
    where id = ${t.id}
  `;
  const run = await runOnAssigned(sql, t.id, userId);
  if (!run)
    throw new Error("createAgentForTask: the first run was not created");
  return {
    status: "ok",
    agentId: agent!.id,
    runId: run.runId,
    runNumber: run.runNumber,
  };
}
