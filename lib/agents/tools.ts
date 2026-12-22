import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { nextTaskNumber, treeCost, type RunContext } from "./context";
import { atomic, type Sql } from "./sql";

/**
 * Tool names the engine implements. They match the names on screens 08 and 09
 * (`save_artifact`, `spawn_agent`); an agent gets the ones in its `tools`
 * column. Names in that column the engine does not implement yet (e.g.
 * `ask_human`, `search_docs`, `mcp_call`) are left out of the model call.
 */
export const ENGINE_TOOLS = [
  "create_subtask",
  "update_task",
  "post_comment",
  "save_artifact",
  "spawn_agent",
  "request_approval",
  "web_search",
] as const;
export type EngineTool = (typeof ENGINE_TOOLS)[number];

/** The default sub-agent budget when the parent does not give one. */
const DEFAULT_CHILD_BUDGET_USD = 1;

/** State the tools share with the engine during one model step. */
export type ToolState = {
  /** Set by `request_approval`: the run pauses after this step. */
  pauseForApprovalId: string | null;
  /** Runs created by `spawn_agent`; the engine enqueues them. */
  spawnedRunIds: string[];
  /** Model cost spent inside tools (web_search), added to the step. */
  extraCostUsd: number;
};

export type ToolDeps = {
  sql: Sql;
  ctx: RunContext;
  state: ToolState;
  webSearch: (query: string) => Promise<{ text: string; costUsd: number }>;
};

/** "create_subtask("איסוף רשימת מתחרים")": the run-log line of a tool call. */
export function formatToolCall(name: string, input: unknown): string {
  const obj = (input ?? {}) as Record<string, unknown>;
  const main = ["title", "name", "query", "summary", "body", "status"]
    .map((k) => obj[k])
    .find((v): v is string => typeof v === "string");
  if (!main) return `${name}()`;
  const short = main.length > 60 ? `${main.slice(0, 57)}...` : main;
  return `${name}("${short}")`;
}

/** Whether the run has an approved request of this kind (sensitive_actions gate). */
async function hasApproved(sql: Sql, runId: string, kind: string) {
  const [row] = await sql<{ ok: boolean }[]>`
    select exists (
      select 1 from public.approvals
      where run_id = ${runId} and kind = ${kind}::public.approval_kind
        and status = 'approved'
    ) as ok
  `;
  return row?.ok ?? false;
}

/** Budget the run can still hand to a new sub-agent. */
async function spawnableBudget(sql: Sql, ctx: RunContext): Promise<number> {
  const spent = await treeCost(sql, ctx.runId);
  const [row] = await sql<{ reserved: number }[]>`
    select coalesce(sum(greatest(budget_usd - cost_usd, 0)), 0)::float8 as reserved
    from public.agent_runs
    where parent_run_id = ${ctx.runId}
      and status in ('queued', 'running', 'awaiting_approval')
  `;
  return Math.max(0, ctx.budgetUsd - spent - (row?.reserved ?? 0));
}

/** The tasks an agent may change: its own task and that task's sub-tasks. */
async function ownTaskId(
  sql: Sql,
  ctx: RunContext,
  number: number | undefined,
): Promise<string | null> {
  if (number === undefined || number === ctx.task.number) return ctx.task.id;
  const [row] = await sql<{ id: string }[]>`
    select id from public.tasks
    where workspace_id = ${ctx.workspaceId} and number = ${number}
      and parent_task_id = ${ctx.task.id}
  `;
  return row?.id ?? null;
}

async function insertSubtask(
  sql: Sql,
  ctx: RunContext,
  title: string,
  description: string | null,
): Promise<{ id: string; number: number }> {
  return atomic(sql, async (tx) => {
    const number = await nextTaskNumber(tx, ctx.workspaceId);
    const [row] = await tx<{ id: string; number: number }[]>`
      insert into public.tasks
        (workspace_id, project_id, parent_task_id, number, title, description,
         status, position, created_by)
      select ${ctx.workspaceId}, ${ctx.task.projectId}, ${ctx.task.id}, ${number},
        ${title}, ${description}, 'todo',
        coalesce(max(position), 0) + 1, ${ctx.createdBy}
      from public.tasks where parent_task_id = ${ctx.task.id}
      returning id, number
    `;
    return row!;
  });
}

/** Builds the tools an agent may use in this run. */
export function buildTools(deps: ToolDeps): ToolSet {
  const { sql, ctx, state } = deps;
  const allowed = new Set(ctx.agent.tools);
  const all: Record<EngineTool, ToolSet[string]> = {
    create_subtask: tool({
      description:
        "Create a sub-task under your task. Use it to break the work into steps.",
      inputSchema: z.object({
        title: z.string().min(1).max(200),
        description: z.string().max(4000).optional(),
      }),
      execute: async ({ title, description }) => {
        const t = await insertSubtask(sql, ctx, title, description ?? null);
        return { created: `#${t.number}`, title };
      },
    }),

    update_task: tool({
      description:
        "Update your task or one of its sub-tasks: title, description or status (todo / in_progress). To finish your task, just give your final answer.",
      inputSchema: z.object({
        number: z
          .number()
          .int()
          .optional()
          .describe("Task number without #; default: your task"),
        title: z.string().min(1).max(200).optional(),
        description: z.string().max(4000).optional(),
        status: z.enum(["todo", "in_progress"]).optional(),
      }),
      execute: async ({ number, title, description, status }) => {
        const id = await ownTaskId(sql, ctx, number);
        if (!id)
          return { error: "You may only update your task or its sub-tasks." };
        const [row] = await sql<{ number: number }[]>`
          update public.tasks set
            title = coalesce(${title ?? null}, title),
            description = coalesce(${description ?? null}, description),
            status = coalesce(${status ?? null}::public.task_status, status),
            updated_at = now()
          where id = ${id}
          returning number
        `;
        return { updated: `#${row!.number}` };
      },
    }),

    post_comment: tool({
      description: "Post a comment on your task, visible to the people on it.",
      inputSchema: z.object({ body: z.string().min(1).max(4000) }),
      execute: async ({ body }) => {
        await sql`
          insert into public.comments (workspace_id, task_id, author_agent_id, body)
          values (${ctx.workspaceId}, ${ctx.task.id}, ${ctx.agent.id}, ${body})
        `;
        return { posted: true };
      },
    }),

    save_artifact: tool({
      description:
        "Save a file (your work product) on the task, e.g. competitors.md.",
      inputSchema: z.object({
        name: z.string().min(1).max(200),
        content: z.string().max(200_000),
        mimeType: z.string().default("text/markdown"),
      }),
      execute: async ({ name, content, mimeType }) => {
        await sql`
          insert into public.artifacts
            (workspace_id, task_id, run_id, name, mime_type, content, created_by)
          values (${ctx.workspaceId}, ${ctx.task.id}, ${ctx.runId}, ${name},
            ${mimeType}, ${content}, ${ctx.createdBy})
        `;
        return { saved: name };
      },
    }),

    spawn_agent: tool({
      description:
        "Start a sub-agent on a new sub-task. It runs in parallel with you and its cost counts toward your budget.",
      inputSchema: z.object({
        title: z.string().min(1).max(200).describe("The sub-task title"),
        instructions: z.string().min(1).max(8000),
        tools: z.array(z.string()).optional(),
        budgetUsd: z.number().positive().optional(),
      }),
      execute: async ({ title, instructions, tools, budgetUsd }) => {
        const depth = ctx.agent.depth + 1;
        const maxDepth = Math.min(
          ctx.agent.maxDepth,
          ctx.workspace.maxAgentDepth,
        );
        if (depth > maxDepth) {
          return {
            error: `Max sub-agent depth (${maxDepth}) reached; do the work yourself.`,
          };
        }
        if (
          ctx.agent.approvalPolicy === "sensitive_actions" &&
          !(await hasApproved(sql, ctx.runId, "spawn_subagents"))
        ) {
          return {
            error:
              "Spawning sub-agents needs approval: call request_approval with kind spawn_subagents first.",
          };
        }
        const available = await spawnableBudget(sql, ctx);
        const budget = Math.min(
          budgetUsd ?? DEFAULT_CHILD_BUDGET_USD,
          available,
        );
        if (budget < 0.01) {
          return { error: "No budget left for a sub-agent." };
        }
        // A sub-agent may use the parent's tools only; at the last level it
        // cannot spawn further.
        const parentTools = ctx.agent.tools;
        const childTools = (tools ?? parentTools).filter(
          (t) =>
            parentTools.includes(t) &&
            (t !== "spawn_agent" || depth < maxDepth),
        );

        const child = await atomic(sql, async (tx) => {
          const sub = await insertSubtask(tx, ctx, title, null);
          const [agent] = await tx<{ id: string }[]>`
            insert into public.agents
              (workspace_id, task_id, parent_agent_id, name, template, model,
               instructions, tools, approval_policy, budget_usd, depth,
               max_depth, status, created_by)
            values (${ctx.workspaceId}, ${sub.id}, ${ctx.agent.id}, ${title},
              'blank', ${ctx.agent.model}, ${instructions}, ${childTools},
              ${ctx.agent.approvalPolicy}, ${budget}, ${depth},
              ${ctx.agent.maxDepth}, 'idle', ${ctx.createdBy})
            returning id
          `;
          await tx`
            update public.tasks set assignee_agent_id = ${agent!.id}
            where id = ${sub.id}
          `;
          const [run] = await tx<{ id: string }[]>`
            insert into public.agent_runs
              (workspace_id, task_id, agent_id, parent_run_id, run_number,
               status, budget_usd, trigger, created_by)
            values (${ctx.workspaceId}, ${ctx.runTaskId}, ${agent!.id},
              ${ctx.runId}, 1, 'queued', ${budget}, 'spawned', ${ctx.createdBy})
            returning id
          `;
          return { task: sub, agentId: agent!.id, runId: run!.id };
        });
        state.spawnedRunIds.push(child.runId);
        return {
          spawned: title,
          task: `#${child.task.number}`,
          budgetUsd: budget,
          tools: childTools,
        };
      },
    }),

    request_approval: tool({
      description:
        "Ask a person to approve something before you do it. Your run pauses until they decide; you will be told the decision.",
      inputSchema: z.object({
        kind: z.enum([
          "spawn_subagents",
          "external_action",
          "sensitive_action",
        ]),
        summary: z
          .string()
          .min(1)
          .max(300)
          .describe(
            "What you ask for, in Hebrew, e.g. 'מבקש ליצור 3 סוכני משנה'",
          ),
        details: z.string().max(1000).optional(),
      }),
      execute: async ({ kind, summary, details }) => {
        const spent = await treeCost(sql, ctx.runId);
        const [row] = await sql<{ id: string }[]>`
          insert into public.approvals
            (workspace_id, task_id, agent_id, run_id, kind, summary, details, cost_usd)
          values (${ctx.workspaceId}, ${ctx.task.id}, ${ctx.agent.id},
            ${ctx.runId}, ${kind}, ${summary}, ${details ?? null}, ${spent})
          returning id
        `;
        state.pauseForApprovalId = row!.id;
        return { status: "pending", approvalId: row!.id };
      },
    }),

    web_search: tool({
      description: "Search the web and get a short summary with sources.",
      inputSchema: z.object({ query: z.string().min(1).max(500) }),
      execute: async ({ query }) => {
        const result = await deps.webSearch(query);
        state.extraCostUsd += result.costUsd;
        return { results: result.text };
      },
    }),
  };

  return Object.fromEntries(
    ENGINE_TOOLS.filter((name) => allowed.has(name)).map((name) => [
      name,
      all[name],
    ]),
  );
}
