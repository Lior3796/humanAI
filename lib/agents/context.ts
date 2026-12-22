import type { ModelMessage } from "ai";
import type { Agent, AgentRun } from "@/db/schema";
import type { Sql } from "./sql";

/** Everything the engine needs to know about one run. */
export type RunContext = {
  runId: string;
  workspaceId: string;
  /** The task the run's cost counts toward (the root task for sub-agents). */
  runTaskId: string;
  parentRunId: string | null;
  status: AgentRun["status"];
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  budgetUsd: number;
  messages: ModelMessage[] | null;
  createdBy: string | null;
  agent: {
    id: string;
    name: string;
    model: string;
    instructions: string | null;
    tools: string[];
    approvalPolicy: Agent["approvalPolicy"];
    depth: number;
    maxDepth: number;
    budgetUsd: number;
  };
  /** The task the agent works on (a sub-task for sub-agents). */
  task: {
    id: string;
    projectId: string;
    number: number;
    title: string;
    description: string | null;
    status: string;
  };
  workspace: { maxAgentDepth: number; maxRunBudgetUsd: number };
};

type Row = Omit<RunContext, "agent" | "task" | "workspace"> & {
  agentId: string;
  agentName: string;
  model: string;
  instructions: string | null;
  tools: string[];
  approvalPolicy: Agent["approvalPolicy"];
  depth: number;
  maxDepth: number;
  agentBudgetUsd: number;
  taskId: string;
  projectId: string;
  taskNumber: number;
  taskTitle: string;
  taskDescription: string | null;
  taskStatus: string;
  maxAgentDepth: number;
  maxRunBudgetUsd: number;
};

export async function loadRunContext(
  sql: Sql,
  runId: string,
): Promise<RunContext | null> {
  const [r] = await sql<Row[]>`
    select
      r.id as "runId",
      r.workspace_id as "workspaceId",
      r.task_id as "runTaskId",
      r.parent_run_id as "parentRunId",
      r.status,
      r.cost_usd::float8 as "costUsd",
      r.input_tokens as "inputTokens",
      r.output_tokens as "outputTokens",
      r.budget_usd::float8 as "budgetUsd",
      r.messages,
      r.created_by as "createdBy",
      a.id as "agentId",
      a.name as "agentName",
      a.model,
      a.instructions,
      a.tools,
      a.approval_policy as "approvalPolicy",
      a.depth,
      a.max_depth as "maxDepth",
      a.budget_usd::float8 as "agentBudgetUsd",
      t.id as "taskId",
      t.project_id as "projectId",
      t.number as "taskNumber",
      t.title as "taskTitle",
      t.description as "taskDescription",
      t.status as "taskStatus",
      w.max_agent_depth as "maxAgentDepth",
      w.max_run_budget_usd::float8 as "maxRunBudgetUsd"
    from public.agent_runs r
    join public.agents a on a.id = r.agent_id
    join public.tasks t on t.id = a.task_id
    join public.workspaces w on w.id = r.workspace_id
    where r.id = ${runId}
  `;
  if (!r) return null;
  return {
    runId: r.runId,
    workspaceId: r.workspaceId,
    runTaskId: r.runTaskId,
    parentRunId: r.parentRunId,
    status: r.status,
    costUsd: r.costUsd,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    budgetUsd: r.budgetUsd,
    messages: r.messages,
    createdBy: r.createdBy,
    agent: {
      id: r.agentId,
      name: r.agentName,
      model: r.model,
      instructions: r.instructions,
      tools: r.tools,
      approvalPolicy: r.approvalPolicy,
      depth: r.depth,
      maxDepth: r.maxDepth,
      budgetUsd: r.agentBudgetUsd,
    },
    task: {
      id: r.taskId,
      projectId: r.projectId,
      number: r.taskNumber,
      title: r.taskTitle,
      description: r.taskDescription,
      status: r.taskStatus,
    },
    workspace: {
      maxAgentDepth: r.maxAgentDepth,
      maxRunBudgetUsd: r.maxRunBudgetUsd,
    },
  };
}

/** What this run and every run it spawned (at any depth) have cost so far. */
export async function treeCost(sql: Sql, runId: string): Promise<number> {
  const [row] = await sql<{ usd: number }[]>`
    with recursive tree as (
      select id, cost_usd from public.agent_runs where id = ${runId}
      union all
      select c.id, c.cost_usd
      from public.agent_runs c join tree on c.parent_run_id = tree.id
    )
    select coalesce(sum(cost_usd), 0)::float8 as usd from tree
  `;
  return row?.usd ?? 0;
}

/** Next free task number in a workspace ("#160"). Call inside a transaction. */
export async function nextTaskNumber(
  sql: Sql,
  workspaceId: string,
): Promise<number> {
  await sql`select pg_advisory_xact_lock(hashtext(${"task-number:" + workspaceId}))`;
  const [row] = await sql<{ n: number }[]>`
    select coalesce(max(number), 0)::int + 1 as n
    from public.tasks where workspace_id = ${workspaceId}
  `;
  return row!.n;
}
