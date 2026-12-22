import type postgres from "postgres";

import type { Agent } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type AgentTreeNode = {
  id: string;
  /** The agent that spawned this one; null for the main agent. */
  parentId: string | null;
  name: string;
  /** 0 for the main agent. */
  depth: number;
  status: Agent["status"];
  tools: string[];
  /** Display name of the person who created the agent. */
  createdByName: string | null;
  /** Sum of the agent's own runs, e.g. "0.38". */
  costUsd: string;
  /** The agent's latest run, opened when the node is clicked. */
  runId: string | null;
};

export type AgentTreeData = {
  task: { id: string; number: number; title: string };
  /** Deepest level in the tree (0 when there are no sub-agents). */
  depth: number;
  /** Max sub-agent depth allowed for the main agent. */
  maxDepth: number;
  /** All runs of the tree (main agent and sub-agents), e.g. "0.84". */
  costUsd: string;
  /** The main agent's budget, e.g. "3.00". */
  budgetUsd: string;
  /** Runs that are still live (queued, running, awaiting approval). */
  liveRunIds: string[];
  /** Main agent first, then breadth first in creation order. */
  nodes: AgentTreeNode[];
};

/** Run statuses that can still be stopped. */
export const LIVE_RUN = ["queued", "running", "awaiting_approval"];

/**
 * Loads the agent tree of a task (screen 10) by its number ("#142"), in the
 * workspaces the connection may read. The main agent is the task's assigned
 * agent, or else its newest top-level agent. Returns null when the task does
 * not exist (or RLS hides it) or has no agent.
 */
export async function loadAgentTree(
  sql: Sql,
  taskNumber: number,
): Promise<AgentTreeData | null> {
  const [root] = await sql<
    {
      taskId: string;
      number: number;
      title: string;
      agentId: string;
      maxDepth: number;
      budgetUsd: string;
    }[]
  >`
    select
      t.id as "taskId",
      t.number,
      t.title,
      a.id as "agentId",
      a.max_depth as "maxDepth",
      to_char(a.budget_usd, 'FM999990.00') as "budgetUsd"
    from public.tasks t
    join public.agents a
      on a.task_id = t.id and a.parent_agent_id is null
    where t.number = ${taskNumber}
    order by (a.id = t.assignee_agent_id) desc, a.created_at desc, a.id
    limit 1
  `;
  if (!root) return null;

  const nodes = await sql<AgentTreeNode[]>`
    with recursive tree as (
      select a.id, a.parent_agent_id, 0 as level
      from public.agents a where a.id = ${root.agentId}
      union all
      select c.id, c.parent_agent_id, tree.level + 1
      from public.agents c join tree on c.parent_agent_id = tree.id
    )
    select
      a.id,
      a.parent_agent_id as "parentId",
      a.name,
      tree.level as depth,
      a.status,
      a.tools,
      m.display_name as "createdByName",
      to_char(coalesce(runs.cost, 0), 'FM999990.00') as "costUsd",
      runs.latest as "runId"
    from tree
    join public.agents a on a.id = tree.id
    left join public.members m
      on m.user_id = a.created_by and m.workspace_id = a.workspace_id
    left join lateral (
      select
        sum(r.cost_usd) as cost,
        (array_agg(r.id order by r.run_number desc, r.created_at desc))[1] as latest
      from public.agent_runs r where r.agent_id = a.id
    ) runs on true
    order by tree.level, a.created_at, a.id
  `;

  const ids = nodes.map((n) => n.id);
  const [totals] = await sql<{ cost: string; live: string[] }[]>`
    select
      to_char(coalesce(sum(r.cost_usd), 0), 'FM999990.00') as cost,
      coalesce(
        array_agg(r.id order by r.created_at) filter (
          where r.status = any(${LIVE_RUN}::public.run_status[])
        ),
        '{}'
      ) as live
    from public.agent_runs r
    where r.agent_id = any(${ids}::uuid[])
  `;

  return {
    task: { id: root.taskId, number: root.number, title: root.title },
    depth: nodes.reduce((max, n) => Math.max(max, n.depth), 0),
    maxDepth: root.maxDepth,
    costUsd: totals?.cost ?? "0.00",
    budgetUsd: root.budgetUsd,
    liveRunIds: totals?.live ?? [],
    nodes: [...nodes],
  };
}
