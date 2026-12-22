import type postgres from "postgres";

import type { Agent } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type AgentRow = {
  id: string;
  name: string;
  taskNumber: number;
  template: Agent["template"];
  model: string;
  status: Agent["status"];
  /** Runs of the agent and all its sub-agents, e.g. "0.84". */
  costUsd: string;
  /** Display name of the member who created the agent, or null. */
  createdBy: string | null;
};

export type AgentsData = {
  workspace: { name: string; monthlyBudgetUsd: number };
  /** Agents per template in the workspace (sub-agents included). */
  templateUses: Partial<Record<Agent["template"], number>>;
  /** Top-level agents: running first, then waiting, idle and finished. */
  agents: AgentRow[];
  /** Sum of agent run costs this calendar month. */
  monthCostUsd: number;
};

/**
 * Loads the agents screen (12) for one user, in the user's first workspace.
 * Returns null when the user has no workspace. Under RLS (`lib/db/as-user.ts`)
 * it only reads what the user may see.
 */
export async function loadAgents(
  sql: Sql,
  userId: string,
): Promise<AgentsData | null> {
  const [me] = await sql<
    { workspaceId: string; name: string; monthlyBudgetUsd: number }[]
  >`
    select m.workspace_id as "workspaceId", w.name,
      w.monthly_budget_usd::float8 as "monthlyBudgetUsd"
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = ${userId}
    order by m.created_at, m.id
    limit 1
  `;
  if (!me) return null;
  const ws = me.workspaceId;

  const [uses, agents, [cost]] = await Promise.all([
    sql<{ template: Agent["template"]; n: number }[]>`
      select template, count(*)::int as n
      from public.agents
      where workspace_id = ${ws}
      group by template
    `,
    sql<AgentRow[]>`
      with recursive tree as (
        select a.id as root, a.id from public.agents a
        where a.workspace_id = ${ws} and a.parent_agent_id is null
        union all
        select tree.root, c.id from public.agents c
        join tree on c.parent_agent_id = tree.id
      ),
      cost as (
        select tree.root, coalesce(sum(r.cost_usd), 0) as usd
        from tree
        left join public.agent_runs r on r.agent_id = tree.id
        group by tree.root
      )
      select
        a.id,
        a.name,
        t.number as "taskNumber",
        a.template,
        a.model,
        a.status,
        to_char(coalesce(cost.usd, 0), 'FM999990.00') as "costUsd",
        m.display_name as "createdBy"
      from public.agents a
      join public.tasks t on t.id = a.task_id
      left join cost on cost.root = a.id
      left join public.members m
        on m.user_id = a.created_by and m.workspace_id = a.workspace_id
      where a.workspace_id = ${ws} and a.parent_agent_id is null
      order by
        array_position(
          array['running', 'awaiting_approval', 'idle', 'done', 'stopped', 'failed']::public.agent_status[],
          a.status
        ),
        t.number
    `,
    sql<{ usd: number }[]>`
      select coalesce(sum(cost_usd), 0)::float8 as usd
      from public.agent_runs
      where workspace_id = ${ws}
        and created_at >= date_trunc('month', now())
    `,
  ]);

  return {
    workspace: { name: me.name, monthlyBudgetUsd: me.monthlyBudgetUsd },
    templateUses: Object.fromEntries(uses.map((u) => [u.template, u.n])),
    agents: [...agents],
    monthCostUsd: cost?.usd ?? 0,
  };
}
