/**
 * The agent engine (issue #13) against the seeded database, with a mock model
 * (no LLM is called). Covers the tool loop, the run log, cost and tokens, the
 * budget stop, approvals, sub-agents with max depth, triggers and stopping.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Every test is rolled back.
 */
import { MockLanguageModelV4 } from "ai/test";
import postgres from "postgres";
import { afterAll, describe, expect, it, vi } from "vitest";

import {
  applyApprovalDecision,
  executeSegment,
  markRunFailed,
  type EngineDeps,
} from "@/lib/agents/engine";
import {
  createRun,
  decideApprovalRow,
  runOnAssigned,
  runOnStatusChanged,
  stopRunRow,
} from "@/lib/agents/runs";

const url = process.env.DATABASE_URL;

const LIOR = "00000000-0000-4000-8000-000000000001"; // SOLID owner
const RONI = "00000000-0000-4000-8000-000000000004"; // SOLID viewer
const SOLID = "10000000-0000-4000-8000-000000000001";
const TASK_150 = "30000000-0000-4000-8000-000000000150"; // todo, ליאור, no agent

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

/** One model reply: text and/or tool calls, with OpenRouter's reported cost. */
type Reply = {
  text?: string;
  calls?: { name: string; input: Record<string, unknown> }[];
  cost?: number;
};

function mockModel(replies: Reply[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const r = replies[Math.min(i, replies.length - 1)]!;
      const n = i++;
      return {
        content: [
          ...(r.text ? [{ type: "text" as const, text: r.text }] : []),
          ...(r.calls ?? []).map((c, j) => ({
            type: "tool-call" as const,
            toolCallId: `call-${n}-${j}`,
            toolName: c.name,
            input: JSON.stringify(c.input),
          })),
        ],
        finishReason: {
          unified: r.calls?.length
            ? ("tool-calls" as const)
            : ("stop" as const),
          raw: undefined,
        },
        usage: {
          inputTokens: {
            total: 100,
            noCache: 100,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: 20, text: 20, reasoning: undefined },
        },
        providerMetadata: { openrouter: { usage: { cost: r.cost ?? 0.01 } } },
        warnings: [],
      };
    },
  });
}

describe.skipIf(!url)("agent engine", () => {
  const sql = postgres(url ?? "", { prepare: false, onnotice: () => {} });
  afterAll(() => sql.end());

  /** Runs `fn` in a transaction that is rolled back (as the service role). */
  async function rollback<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    let result: T | undefined;
    await sql
      .begin(async (tx) => {
        result = await fn(tx);
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
    return result as T;
  }

  /** Puts a new agent on task #150 and queues a run. */
  async function agentOn150(
    tx: Tx,
    opts: {
      policy?: "autonomous" | "before_finish" | "sensitive_actions";
      budget?: number;
      tools?: string[];
      depth?: number;
      maxDepth?: number;
    } = {},
  ) {
    const [agent] = await tx<{ id: string }[]>`
      insert into public.agents
        (workspace_id, task_id, name, template, model, instructions, tools,
         approval_policy, budget_usd, depth, max_depth, created_by)
      values (${SOLID}, ${TASK_150}, 'סוכן בדיקה', 'research', 'Claude Sonnet',
        'בדוק ספקים', ${opts.tools ?? ["create_subtask", "update_task", "post_comment", "save_artifact", "spawn_agent", "request_approval", "web_search"]},
        ${opts.policy ?? "before_finish"}, ${opts.budget ?? 3},
        ${opts.depth ?? 0}, ${opts.maxDepth ?? 3}, ${LIOR})
      returning id
    `;
    await tx`update public.tasks set assignee_user_id = null, assignee_agent_id = ${agent!.id} where id = ${TASK_150}`;
    const run = await createRun(tx, {
      agentId: agent!.id,
      trigger: "manual",
      userId: LIOR,
    });
    return { agentId: agent!.id, runId: run!.runId };
  }

  const steps = (tx: Tx, runId: string) =>
    tx<
      { kind: string; toolName: string | null; content: string; cost: number }[]
    >`
      select kind, tool_name as "toolName", content, cost_usd::float8 as cost
      from public.run_steps where run_id = ${runId} order by seq
    `;
  const run = async (tx: Tx, runId: string) =>
    (
      await tx<
        {
          status: string;
          cost: number;
          inputTokens: number;
          outputTokens: number;
          error: string | null;
          trigger: string;
        }[]
      >`
        select status, cost_usd::float8 as cost, input_tokens as "inputTokens",
          output_tokens as "outputTokens", error, trigger
        from public.agent_runs where id = ${runId}
      `
    )[0]!;
  const taskStatus = async (tx: Tx, id: string) =>
    (
      await tx<
        { status: string }[]
      >`select status from public.tasks where id = ${id}`
    )[0]!.status;

  it("uses tools, logs every step, counts tokens and cost, asks before finishing", async () => {
    await rollback(async (tx) => {
      const { agentId, runId } = await agentOn150(tx);
      const deps: EngineDeps = {
        sql: tx,
        model: () =>
          mockModel([
            {
              text: "מפרק את המשימה לשלבים.",
              calls: [
                { name: "create_subtask", input: { title: "רשימת ספקים" } },
                {
                  name: "save_artifact",
                  input: { name: "vendors.md", content: "# ספקים" },
                },
                { name: "post_comment", input: { body: "התחלתי לעבוד" } },
              ],
              cost: 0.02,
            },
            { text: "סיימתי: 3 ספקים בקובץ vendors.md", cost: 0.03 },
          ]),
      };

      const out = await executeSegment(deps, runId);
      expect(out.kind).toBe("awaiting_approval");

      expect(
        (await steps(tx, runId)).map((s) => [s.kind, s.toolName, s.content]),
      ).toEqual([
        ["thought", null, "מפרק את המשימה לשלבים."],
        ["tool", "create_subtask", 'create_subtask("רשימת ספקים")'],
        ["tool", "save_artifact", 'save_artifact("vendors.md")'],
        ["tool", "post_comment", 'post_comment("התחלתי לעבוד")'],
        ["result", null, "סיימתי: 3 ספקים בקובץ vendors.md"],
      ]);
      const r = await run(tx, runId);
      expect(r).toMatchObject({
        status: "awaiting_approval",
        inputTokens: 200,
        outputTokens: 40,
      });
      expect(r.cost).toBeCloseTo(0.05);

      // The tools wrote real rows.
      const [sub] = await tx<{ title: string; status: string }[]>`
        select title, status from public.tasks where parent_task_id = ${TASK_150}`;
      expect(sub).toEqual({ title: "רשימת ספקים", status: "todo" });
      const [art] =
        await tx`select name from public.artifacts where run_id = ${runId}`;
      expect(art).toEqual({ name: "vendors.md" });
      const [comment] =
        await tx`select body from public.comments where author_agent_id = ${agentId}`;
      expect(comment).toEqual({ body: "התחלתי לעבוד" });

      // before_finish: the task waits for a person.
      expect(await taskStatus(tx, TASK_150)).toBe("awaiting_approval");
      if (out.kind !== "awaiting_approval") return;
      const [approval] = await tx`
        select kind, status, summary from public.approvals where id = ${out.approvalId}`;
      expect(approval).toEqual({
        kind: "complete_task",
        status: "pending",
        summary: "מבקש לסמן את המשימה כהושלמה",
      });

      await decideApprovalRow(tx, {
        approvalId: out.approvalId,
        decision: "approved",
        userId: LIOR,
      });
      expect(await applyApprovalDecision(tx, out.approvalId)).toEqual({
        resume: false,
        outcome: { kind: "finished" },
      });
      expect((await run(tx, runId)).status).toBe("succeeded");
      expect(await taskStatus(tx, TASK_150)).toBe("done");
      const [agent] =
        await tx`select status from public.agents where id = ${agentId}`;
      expect(agent).toEqual({ status: "done" });
    });
  });

  it("a rejected result goes back to the model with the reviewer's note", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx);
      const model = mockModel([
        { text: "גרסה ראשונה" },
        { text: "גרסה שנייה, עם מחירים" },
      ]);
      const deps: EngineDeps = { sql: tx, model: () => model };
      const first = await executeSegment(deps, runId);
      if (first.kind !== "awaiting_approval") throw new Error(first.kind);

      await decideApprovalRow(tx, {
        approvalId: first.approvalId,
        decision: "rejected",
        note: "חסרים מחירים",
        userId: LIOR,
      });
      expect(await applyApprovalDecision(tx, first.approvalId)).toEqual({
        resume: true,
      });
      expect(await taskStatus(tx, TASK_150)).toBe("in_progress");

      const second = await executeSegment(deps, runId);
      expect(second.kind).toBe("awaiting_approval");
      // The second model call saw the note.
      const prompt = JSON.stringify(model.doGenerateCalls[1]!.prompt);
      expect(prompt).toContain("חסרים מחירים");
    });
  });

  it("autonomous agents finish the task without asking", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx, { policy: "autonomous" });
      const out = await executeSegment(
        { sql: tx, model: () => mockModel([{ text: "בוצע" }]) },
        runId,
      );
      expect(out).toEqual({ kind: "finished" });
      expect((await run(tx, runId)).status).toBe("succeeded");
      expect(await taskStatus(tx, TASK_150)).toBe("done");
    });
  });

  it("stops when the budget runs out", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx, { budget: 0.05 });
      const busy: Reply = {
        text: "עוד חיפוש",
        calls: [{ name: "update_task", input: { status: "in_progress" } }],
        cost: 0.03,
      };
      const out = await executeSegment(
        { sql: tx, model: () => mockModel([busy]) },
        runId,
      );
      expect(out).toEqual({ kind: "stopped", reason: "budget_exhausted" });
      const r = await run(tx, runId);
      expect(r).toMatchObject({ status: "stopped", error: "budget_exhausted" });
      expect(r.cost).toBeCloseTo(0.06); // 2 calls; the second crossed $0.05
      const log = await steps(tx, runId);
      expect(log.at(-1)?.content).toMatch(/^הריצה נעצרה: התקציב נגמר/);
    });
  });

  it("spawns a sub-agent on a new sub-task, within its depth", async () => {
    await rollback(async (tx) => {
      const { agentId, runId } = await agentOn150(tx);
      const enqueue = vi.fn(async () => {});
      const out = await executeSegment(
        {
          sql: tx,
          enqueue,
          model: () =>
            mockModel([
              {
                calls: [
                  {
                    name: "spawn_agent",
                    input: {
                      title: "השוואת מחירים",
                      instructions: "השווה מחירים",
                      tools: ["web_search", "spawn_agent"],
                      budgetUsd: 0.5,
                    },
                  },
                ],
              },
              { text: "ממתין לסוכן המשנה" },
            ]),
        },
        runId,
      );
      expect(out.kind).toBe("awaiting_approval");

      const [child] = await tx<
        {
          id: string;
          depth: number;
          tools: string[];
          budget: number;
          taskTitle: string;
          assigned: boolean;
        }[]
      >`
        select a.id, a.depth, a.tools, a.budget_usd::float8 as budget,
          t.title as "taskTitle", t.assignee_agent_id = a.id as assigned
        from public.agents a join public.tasks t on t.id = a.task_id
        where a.parent_agent_id = ${agentId}`;
      expect(child).toMatchObject({
        depth: 1,
        tools: ["web_search", "spawn_agent"],
        budget: 0.5,
        taskTitle: "השוואת מחירים",
        assigned: true,
      });
      const [childRun] = await tx<
        { id: string; parentRunId: string; trigger: string; taskId: string }[]
      >`
        select id, parent_run_id as "parentRunId", trigger, task_id as "taskId"
        from public.agent_runs where agent_id = ${child!.id}`;
      expect(childRun).toMatchObject({
        parentRunId: runId,
        trigger: "spawned",
        taskId: TASK_150, // counts toward the root task
      });
      expect(enqueue).toHaveBeenCalledWith([childRun!.id]);
    });
  });

  it("refuses to spawn past the max depth", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx, { depth: 1, maxDepth: 1 });
      await executeSegment(
        {
          sql: tx,
          model: () =>
            mockModel([
              {
                calls: [
                  {
                    name: "spawn_agent",
                    input: { title: "עמוק מדי", instructions: "x" },
                  },
                ],
              },
              { text: "אעשה לבד" },
            ]),
        },
        runId,
      );
      const [tool] = await tx<{ data: { output: { error?: string } } }[]>`
        select data from public.run_steps where run_id = ${runId} and kind = 'tool'`;
      expect(tool!.data.output.error).toMatch(/Max sub-agent depth/);
      const [count] = await tx<{ n: number }[]>`
        select count(*)::int as n from public.agent_runs where parent_run_id = ${runId}`;
      expect(count!.n).toBe(0);
    });
  });

  it("sensitive_actions: spawning waits for an approval", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx, { policy: "sensitive_actions" });
      const out = await executeSegment(
        {
          sql: tx,
          model: () =>
            mockModel([
              {
                calls: [
                  {
                    name: "spawn_agent",
                    input: { title: "תת", instructions: "x" },
                  },
                ],
              },
              {
                calls: [
                  {
                    name: "request_approval",
                    input: {
                      kind: "spawn_subagents",
                      summary: "מבקש ליצור סוכן משנה",
                    },
                  },
                ],
              },
            ]),
        },
        runId,
      );
      if (out.kind !== "awaiting_approval") throw new Error(out.kind);
      const [first] = await tx<{ data: { output: { error?: string } } }[]>`
        select data from public.run_steps
        where run_id = ${runId} and tool_name = 'spawn_agent'`;
      expect(first!.data.output.error).toMatch(/needs approval/);
      const [approval] = await tx`
        select kind, summary from public.approvals where id = ${out.approvalId}`;
      expect(approval).toEqual({
        kind: "spawn_subagents",
        summary: "מבקש ליצור סוכן משנה",
      });
      expect((await run(tx, runId)).status).toBe("awaiting_approval");

      await decideApprovalRow(tx, {
        approvalId: out.approvalId,
        decision: "approved",
        userId: LIOR,
      });
      expect(await applyApprovalDecision(tx, out.approvalId)).toEqual({
        resume: true,
      });
      expect((await run(tx, runId)).status).toBe("running");
    });
  });

  it("starts runs from triggers: assigned, status change, manual", async () => {
    await rollback(async (tx) => {
      const [agent] = await tx<{ id: string }[]>`
        insert into public.agents (workspace_id, task_id, name, model, created_by)
        values (${SOLID}, ${TASK_150}, 'סוכן', 'Claude Sonnet', ${LIOR})
        returning id`;
      await tx`update public.tasks set assignee_user_id = null, assignee_agent_id = ${agent!.id} where id = ${TASK_150}`;

      const assigned = await runOnAssigned(tx, TASK_150, LIOR);
      expect(assigned?.runNumber).toBe(1);
      expect((await run(tx, assigned!.runId)).trigger).toBe("assigned");
      // One live run per agent.
      expect(await runOnAssigned(tx, TASK_150, LIOR)).toBeNull();

      expect(await stopRunRow(tx, assigned!.runId)).toBe(true);
      expect(await stopRunRow(tx, assigned!.runId)).toBe(false);
      expect(
        await executeSegment(
          { sql: tx, model: () => mockModel([]) },
          assigned!.runId,
        ),
      ).toEqual({ kind: "stopped", reason: "stopped" });

      // Status change starts a run only when the task moves to in_progress.
      expect(await runOnStatusChanged(tx, TASK_150, LIOR)).toBeNull(); // todo
      await tx`update public.tasks set status = 'in_progress' where id = ${TASK_150}`;
      const moved = await runOnStatusChanged(tx, TASK_150, LIOR);
      expect(moved?.runNumber).toBe(2);
      expect((await run(tx, moved!.runId)).trigger).toBe("status_changed");

      await markRunFailed(tx, moved!.runId, "boom");
      expect(await run(tx, moved!.runId)).toMatchObject({
        status: "failed",
        error: "boom",
      });
    });
  });

  it("RLS: a viewer cannot start a run, an owner can", async () => {
    const asUser = (user: string) =>
      rollback(async (tx) => {
        const claims = JSON.stringify({ sub: user, role: "authenticated" });
        await tx`select set_config('request.jwt.claims', ${claims}, true)`;
        await tx`set local role authenticated`;
        return createRun(tx, {
          agentId: "40000000-0000-4000-8000-000000000155", // idle, on #155
          trigger: "manual",
          userId: user,
        });
      });
    await expect(asUser(RONI)).rejects.toThrow(/row-level security/);
    expect(await asUser(LIOR)).toMatchObject({ runNumber: 1 });
  });
});
