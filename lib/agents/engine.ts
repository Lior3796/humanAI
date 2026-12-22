import {
  generateText,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from "ai";
import type { AgentRun } from "@/db/schema";
import { loadRunContext, treeCost, type RunContext } from "./context";
import { callCost, createModel, createSearchModel } from "./models";
import type { Sql } from "./sql";
import { buildTools, formatToolCall, type ToolState } from "./tools";

/**
 * The agent engine (issue #13). A run is executed in segments: a segment calls
 * the model one step at a time, saves every step as a `run_steps` row, adds
 * up tokens and cost, and ends when the run
 *   - finishes (the model gives its final answer),
 *   - pauses for a person's approval (`request_approval`, or finishing under
 *     an approval policy), or
 *   - stops (budget used up, stopped by a person, or too many steps).
 * The Inngest function (`lib/inngest/agent-run.ts`) runs segments as durable
 * steps and waits for approval decisions between them.
 */

export type SegmentOutcome =
  | { kind: "finished" }
  | { kind: "awaiting_approval"; approvalId: string }
  | {
      kind: "stopped";
      reason: "budget_exhausted" | "stopped" | "max_steps" | "not_found";
    };

export type EngineDeps = {
  sql: Sql;
  /** The model for an agent's model label; tests pass a mock. */
  model?: (label: string) => LanguageModel;
  /** Web search for the `web_search` tool. */
  webSearch?: (
    query: string,
    label: string,
  ) => Promise<{ text: string; costUsd: number }>;
  /** Starts the runs that `spawn_agent` created (sends their Inngest events). */
  enqueue?: (runIds: string[]) => Promise<void>;
  /** Model steps per segment before the run is stopped. */
  maxSteps?: number;
};

const DEFAULT_MAX_STEPS = 30;
const FINISHED: AgentRun["status"][] = ["succeeded", "failed", "stopped"];

async function defaultWebSearch(query: string, label: string) {
  const res = await generateText({
    model: createSearchModel(label),
    prompt: `Search the web for: ${query}\nReturn the 5 most relevant findings, each with its source URL.`,
  });
  return {
    text: res.text,
    costUsd: callCost(label, res.usage, res.providerMetadata),
  };
}

export function systemPrompt(ctx: RunContext, tools: ToolSet): string {
  const policy = {
    autonomous: "When you finish, your task is marked done.",
    before_finish:
      "When you finish, a person reviews your result before the task is marked done.",
    sensitive_actions:
      "When you finish, a person reviews your result. Before spawning sub-agents or any external or sensitive action, call request_approval.",
  }[ctx.agent.approvalPolicy];
  return [
    `You are "${ctx.agent.name}", an AI agent in HumanAI, a task manager where people and AI agents work on the same board.`,
    `Your task is #${ctx.task.number}. Work on it with your tools, then give a short final answer that sums up what you did.`,
    `Write everything people will read (sub-tasks, comments, files, approvals, your final answer) in Hebrew.`,
    `Budget for this run: $${ctx.budgetUsd.toFixed(2)}, sub-agents included. Sub-agent depth: ${ctx.agent.depth} of ${Math.min(ctx.agent.maxDepth, ctx.workspace.maxAgentDepth)}.`,
    policy,
    `Your tools: ${Object.keys(tools).join(", ") || "none"}.`,
    ctx.agent.instructions ? `Instructions:\n${ctx.agent.instructions}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function taskPrompt(ctx: RunContext): string {
  return [`#${ctx.task.number} ${ctx.task.title}`, ctx.task.description ?? ""]
    .filter(Boolean)
    .join("\n\n");
}

async function nextSeq(sql: Sql, runId: string): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    select coalesce(max(seq), 0)::int + 1 as n
    from public.run_steps where run_id = ${runId}
  `;
  return row!.n;
}

type StepRow = {
  kind: "thought" | "tool" | "result";
  toolName?: string | null;
  content: string;
  data?: unknown;
  costUsd?: number;
};

/** Appends rows to the run log, in order. */
export async function addSteps(
  sql: Sql,
  ctx: Pick<RunContext, "runId" | "workspaceId">,
  rows: StepRow[],
): Promise<void> {
  let seq = await nextSeq(sql, ctx.runId);
  for (const r of rows) {
    await sql`
      insert into public.run_steps
        (workspace_id, run_id, seq, kind, tool_name, content, data, cost_usd)
      values (${ctx.workspaceId}, ${ctx.runId}, ${seq++}, ${r.kind},
        ${r.toolName ?? null}, ${r.content},
        ${r.data === undefined ? null : sql.json(r.data as never)},
        ${r.costUsd ?? 0})
    `;
  }
}

/** Sets the run's and its agent's status together. */
async function setStatus(
  sql: Sql,
  ctx: RunContext,
  run: AgentRun["status"],
  agent:
    "idle" | "running" | "awaiting_approval" | "done" | "stopped" | "failed",
  error: string | null = null,
) {
  const finished = FINISHED.includes(run);
  await sql`
    update public.agent_runs set
      status = ${run},
      error = coalesce(${error}, error),
      started_at = coalesce(started_at, now()),
      finished_at = case when ${finished} then now() else finished_at end
    where id = ${ctx.runId}
  `;
  await sql`update public.agents set status = ${agent} where id = ${ctx.agent.id}`;
}

async function setTaskStatus(sql: Sql, taskId: string, status: string) {
  await sql`
    update public.tasks set status = ${status}::public.task_status, updated_at = now()
    where id = ${taskId}
  `;
}

async function stopForBudget(sql: Sql, ctx: RunContext, spent: number) {
  await addSteps(sql, ctx, [
    {
      kind: "result",
      content: `הריצה נעצרה: התקציב נגמר ($${spent.toFixed(2)} מתוך $${ctx.budgetUsd.toFixed(2)})`,
    },
  ]);
  await setStatus(sql, ctx, "stopped", "stopped", "budget_exhausted");
}

/** The model gave its final answer: finish now, or ask a person first. */
async function finish(
  sql: Sql,
  ctx: RunContext,
  text: string,
  spent: number,
): Promise<SegmentOutcome> {
  if (ctx.agent.approvalPolicy === "autonomous") {
    await setTaskStatus(sql, ctx.task.id, "done");
    await setStatus(sql, ctx, "succeeded", "done");
    return { kind: "finished" };
  }
  const [row] = await sql<{ id: string }[]>`
    insert into public.approvals
      (workspace_id, task_id, agent_id, run_id, kind, summary, details, cost_usd)
    values (${ctx.workspaceId}, ${ctx.task.id}, ${ctx.agent.id}, ${ctx.runId},
      'complete_task', 'מבקש לסמן את המשימה כהושלמה',
      ${text.slice(0, 1000) || null}, ${spent})
    returning id
  `;
  await setTaskStatus(sql, ctx.task.id, "awaiting_approval");
  await setStatus(sql, ctx, "awaiting_approval", "awaiting_approval");
  return { kind: "awaiting_approval", approvalId: row!.id };
}

/**
 * Runs the next segment of a run. Safe to call again after a crash: the
 * conversation is saved after every model step, so a retry continues from the
 * last saved step.
 */
export async function executeSegment(
  deps: EngineDeps,
  runId: string,
): Promise<SegmentOutcome> {
  const { sql } = deps;
  const ctx = await loadRunContext(sql, runId);
  if (!ctx) return { kind: "stopped", reason: "not_found" };
  if (ctx.status === "stopped") return { kind: "stopped", reason: "stopped" };
  if (ctx.status === "succeeded") return { kind: "finished" };
  if (ctx.status === "failed") return { kind: "stopped", reason: "stopped" };
  if (ctx.status === "awaiting_approval") {
    const [pending] = await sql<{ id: string }[]>`
      select id from public.approvals
      where run_id = ${runId} and status = 'pending'
      order by created_at desc limit 1
    `;
    if (pending) return { kind: "awaiting_approval", approvalId: pending.id };
  }

  const model = (deps.model ?? createModel)(ctx.agent.model);
  const webSearch = (q: string) =>
    (deps.webSearch ?? defaultWebSearch)(q, ctx.agent.model);
  const messages: ModelMessage[] = ctx.messages ?? [
    { role: "user", content: taskPrompt(ctx) },
  ];
  if (ctx.task.status === "todo") {
    await setTaskStatus(sql, ctx.task.id, "in_progress");
  }
  await setStatus(sql, ctx, "running", "running");

  let cost = ctx.costUsd;
  let inputTokens = ctx.inputTokens;
  let outputTokens = ctx.outputTokens;
  const maxSteps = deps.maxSteps ?? DEFAULT_MAX_STEPS;

  for (let step = 0; step < maxSteps; step++) {
    // A person may have stopped the run between steps.
    const [now] = await sql<{ status: AgentRun["status"] }[]>`
      select status from public.agent_runs where id = ${runId}
    `;
    if (now?.status === "stopped")
      return { kind: "stopped", reason: "stopped" };

    const spentBefore = await treeCost(sql, runId);
    if (spentBefore >= ctx.budgetUsd) {
      await stopForBudget(sql, ctx, spentBefore);
      return { kind: "stopped", reason: "budget_exhausted" };
    }

    const state: ToolState = {
      pauseForApprovalId: null,
      spawnedRunIds: [],
      extraCostUsd: 0,
    };
    const tools = buildTools({ sql, ctx, state, webSearch });
    const result = await generateText({
      model,
      system: systemPrompt(ctx, tools),
      messages,
      tools,
      // Traced to Langfuse when it is configured (instrumentation.ts).
      telemetry: { functionId: "agent-run" },
    });

    const stepCost =
      callCost(ctx.agent.model, result.usage, result.providerMetadata) +
      state.extraCostUsd;
    cost += stepCost;
    inputTokens += result.usage.inputTokens ?? 0;
    outputTokens += result.usage.outputTokens ?? 0;
    messages.push(...result.responseMessages);

    const done = result.toolCalls.length === 0;
    const rows: StepRow[] = [];
    const text = result.text.trim();
    if (text) rows.push({ kind: done ? "result" : "thought", content: text });
    for (const call of result.toolCalls) {
      const res = result.toolResults.find(
        (r) => r.toolCallId === call.toolCallId,
      );
      rows.push({
        kind: "tool",
        toolName: call.toolName,
        content: formatToolCall(call.toolName, call.input),
        data: { input: call.input, output: res?.output ?? null },
      });
    }
    if (rows.length === 0) rows.push({ kind: "thought", content: "" });
    rows[0]!.costUsd = stepCost;
    await addSteps(sql, ctx, rows);
    await sql`
      update public.agent_runs set
        cost_usd = ${cost},
        input_tokens = ${inputTokens},
        output_tokens = ${outputTokens},
        messages = ${sql.json(messages as never)}
      where id = ${runId}
    `;

    if (state.spawnedRunIds.length > 0 && deps.enqueue) {
      await deps.enqueue(state.spawnedRunIds);
    }

    const spent = await treeCost(sql, runId);
    if (state.pauseForApprovalId) {
      await setStatus(sql, ctx, "awaiting_approval", "awaiting_approval");
      return {
        kind: "awaiting_approval",
        approvalId: state.pauseForApprovalId,
      };
    }
    if (done) return finish(sql, ctx, text, spent);
    if (spent >= ctx.budgetUsd) {
      await stopForBudget(sql, ctx, spent);
      return { kind: "stopped", reason: "budget_exhausted" };
    }
  }

  await addSteps(sql, ctx, [
    { kind: "result", content: `הריצה נעצרה אחרי ${maxSteps} צעדים` },
  ]);
  await setStatus(sql, ctx, "stopped", "stopped", "max_steps");
  return { kind: "stopped", reason: "max_steps" };
}

export type DecisionOutcome =
  { resume: true } | { resume: false; outcome: SegmentOutcome };

/**
 * Applies a person's decision on an approval to the paused run (after
 * `decideApproval` saved it): finishing approved closes the task; anything
 * else is told to the model and the run continues.
 */
export async function applyApprovalDecision(
  sql: Sql,
  approvalId: string,
): Promise<DecisionOutcome> {
  const [a] = await sql<
    {
      runId: string | null;
      kind: string;
      status: string;
      summary: string;
      note: string | null;
    }[]
  >`
    select run_id as "runId", kind, status, summary, note
    from public.approvals where id = ${approvalId}
  `;
  if (!a?.runId || a.status === "pending") {
    return { resume: false, outcome: { kind: "stopped", reason: "not_found" } };
  }
  const ctx = await loadRunContext(sql, a.runId);
  if (!ctx) {
    return { resume: false, outcome: { kind: "stopped", reason: "not_found" } };
  }
  if (ctx.status === "stopped" || ctx.status === "failed") {
    return { resume: false, outcome: { kind: "stopped", reason: "stopped" } };
  }
  // Already applied (the approvals screen applies a decision right away, then
  // the waiting Inngest function calls this again): do not apply it twice.
  if (ctx.status === "succeeded") {
    return { resume: false, outcome: { kind: "finished" } };
  }
  if (ctx.status !== "awaiting_approval") return { resume: true };

  const approved = a.status === "approved";
  const note = a.note ? ` הערה: ${a.note}` : "";
  if (approved && a.kind === "complete_task") {
    await addSteps(sql, ctx, [
      { kind: "result", content: `המשימה אושרה והושלמה.${note}` },
    ]);
    await setTaskStatus(sql, ctx.task.id, "done");
    await setStatus(sql, ctx, "succeeded", "done");
    return { resume: false, outcome: { kind: "finished" } };
  }

  const messages = [...(ctx.messages ?? [])];
  messages.push({
    role: "user",
    content: approved
      ? `Approved: "${a.summary}".${a.note ? ` Note from the reviewer: ${a.note}` : ""} Continue.`
      : a.kind === "complete_task"
        ? `The reviewer did not accept your result yet.${a.note ? ` Their note: ${a.note}` : ""} Keep working on the task, then give a new final answer.`
        : `Rejected: "${a.summary}".${a.note ? ` Their note: ${a.note}` : ""} Continue without it.`,
  });
  await addSteps(sql, ctx, [
    {
      kind: "result",
      content: approved
        ? `אושר: ${a.summary}.${note}`
        : `נדחה: ${a.summary}.${note}`,
    },
  ]);
  if (a.kind === "complete_task") {
    await setTaskStatus(sql, ctx.task.id, "in_progress");
  }
  await sql`
    update public.agent_runs set messages = ${sql.json(messages as never)}
    where id = ${ctx.runId}
  `;
  await setStatus(sql, ctx, "running", "running");
  return { resume: true };
}

/**
 * A person rejected the request a run waits on (screen 11, "דחייה"): the run
 * and its agent stop, and the rejection and its note go into the run log.
 * Returns false when the run had already finished.
 */
export async function stopRunOnRejection(
  sql: Sql,
  approvalId: string,
): Promise<boolean> {
  const [a] = await sql<
    { runId: string | null; summary: string; note: string | null }[]
  >`
    select run_id as "runId", summary, note
    from public.approvals where id = ${approvalId} and status = 'rejected'
  `;
  if (!a?.runId) return false;
  const ctx = await loadRunContext(sql, a.runId);
  if (!ctx || FINISHED.includes(ctx.status)) return false;
  const note = a.note ? ` הערה: ${a.note}` : "";
  await addSteps(sql, ctx, [
    { kind: "result", content: `נדחה: ${a.summary}.${note} הריצה נעצרה.` },
  ]);
  await setStatus(sql, ctx, "stopped", "stopped", "approval_rejected");
  return true;
}

/** Marks a run failed (Inngest gave up after its retries). */
export async function markRunFailed(
  sql: Sql,
  runId: string,
  error: string,
): Promise<void> {
  const ctx = await loadRunContext(sql, runId);
  if (!ctx || FINISHED.includes(ctx.status)) return;
  await addSteps(sql, ctx, [
    { kind: "result", content: "הריצה נכשלה. אפשר להריץ שוב." },
  ]);
  await setStatus(sql, ctx, "failed", "failed", error.slice(0, 1000));
}

/** An approval waited too long: the run stops, the request stays pending. */
export async function expireRun(sql: Sql, runId: string): Promise<void> {
  const ctx = await loadRunContext(sql, runId);
  if (!ctx || FINISHED.includes(ctx.status)) return;
  await addSteps(sql, ctx, [
    { kind: "result", content: "הריצה נעצרה: לא התקבלה החלטה על הבקשה" },
  ]);
  await setStatus(sql, ctx, "stopped", "stopped", "approval_timeout");
}
