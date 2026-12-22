/**
 * Approvals (screen 11) end to end through the agent engine (#13), with a
 * mock model (no LLM is called): a real run pauses on a request, a person
 * decides through the approvals screen's path (`decideApprovalTx`, under RLS),
 * and the run loop (`driveRun`, the Inngest function's body) resumes on
 * "approved" and stops on "rejected".
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Every test is rolled back.
 */
import { MockLanguageModelV4 } from "ai/test";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { decideApprovalTx } from "@/lib/agents/decide";
import {
  applyApprovalDecision,
  executeSegment,
  type EngineDeps,
} from "@/lib/agents/engine";
import { createRun, type Decision } from "@/lib/agents/runs";
import { driveRun, type RunSteps, type RunWork } from "@/lib/inngest/agent-run";

const url = process.env.DATABASE_URL;

const LIOR = "00000000-0000-4000-8000-000000000001"; // SOLID owner
const SOLID = "10000000-0000-4000-8000-000000000001";
const TASK_150 = "30000000-0000-4000-8000-000000000150"; // todo, no agent

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

/** One model reply: text and/or tool calls. */
type Reply = {
  text?: string;
  calls?: { name: string; input: Record<string, unknown> }[];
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
        providerMetadata: { openrouter: { usage: { cost: 0.01 } } },
        warnings: [],
      };
    },
  });
}

/** The agent asks to open a PR, then gives its final answer. */
const askThenFinish: Reply[] = [
  {
    text: "צריך אישור לפני PR.",
    calls: [
      {
        name: "request_approval",
        input: {
          kind: "external_action",
          summary: "מבקש לפתוח PR ב-GitHub (כלי חיצוני)",
        },
      },
    ],
  },
  { text: "פתחתי את ה-PR וסיימתי." },
];

describe.skipIf(!url)("approvals through the agent engine", () => {
  const sql = postgres(url ?? "", { prepare: false, onnotice: () => {} });
  afterAll(() => sql.end());

  async function rollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
    await sql
      .begin(async (tx) => {
        await fn(tx);
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
  }

  /** A new "before_finish" agent on task #150 with a queued run. */
  async function agentOn150(tx: Tx) {
    const [agent] = await tx<{ id: string }[]>`
      insert into public.agents
        (workspace_id, task_id, name, template, model, tools, approval_policy,
         budget_usd, created_by)
      values (${SOLID}, ${TASK_150}, 'סוכן קוד', 'code', 'Claude Sonnet',
        ${["request_approval", "post_comment"]}, 'before_finish', 3, ${LIOR})
      returning id`;
    await tx`update public.tasks set assignee_user_id = null,
      assignee_agent_id = ${agent!.id} where id = ${TASK_150}`;
    const run = await createRun(tx, {
      agentId: agent!.id,
      trigger: "manual",
      userId: LIOR,
    });
    return { agentId: agent!.id, runId: run!.runId };
  }

  /** ליאור decides on the approvals screen: the API's path, under RLS. */
  async function personDecides(
    tx: Tx,
    approvalId: string,
    decision: Decision,
    note: string | null,
  ) {
    const claims = JSON.stringify({ sub: LIOR, role: "authenticated" });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`set local role authenticated`;
    const result = await decideApprovalTx(tx, {
      userId: LIOR,
      approvalId,
      decision,
      note,
    });
    await tx`reset role`;
    expect(result.status).toBe("ok");
    return result;
  }

  /**
   * The Inngest function's loop with real engine work on `tx`. Each wait for
   * a decision is answered by a person deciding, in order.
   */
  function drive(
    tx: Tx,
    runId: string,
    model: MockLanguageModelV4,
    decisions: [Decision, string | null][],
  ) {
    const deps: EngineDeps = { sql: tx, model: () => model };
    const work: RunWork = {
      segment: (id) => executeSegment(deps, id),
      approvalStatus: async (approvalId) =>
        (
          await tx<{ status: string }[]>`
            select status from public.approvals where id = ${approvalId}`
        )[0]!.status,
      applyDecision: (approvalId) => applyApprovalDecision(tx, approvalId),
      expire: async () => {
        throw new Error("no decision expected to time out");
      },
      fail: async (_id, error) => {
        throw new Error(error);
      },
    };
    const waits: string[] = [];
    const step: RunSteps = {
      run: (_id, fn) => fn(),
      waitForEvent: async (_id, opts) => {
        const approvalId = /"([0-9a-f-]{36})"/.exec(opts.if)![1]!;
        waits.push(approvalId);
        const next = decisions.shift();
        if (!next) return null;
        await personDecides(tx, approvalId, ...next);
        return { data: { approvalId, runId } };
      },
    };
    return { run: () => driveRun(runId, step, work), waits };
  }

  const state = async (tx: Tx, runId: string) =>
    (
      await tx`
        select r.status as run, a.status as agent, t.status as task
        from public.agent_runs r
        join public.agents a on a.id = r.agent_id
        join public.tasks t on t.id = a.task_id
        where r.id = ${runId}`
    )[0];

  const log = async (tx: Tx, runId: string) =>
    (
      await tx<{ content: string }[]>`
        select content from public.run_steps where run_id = ${runId}
        order by seq`
    ).map((s) => s.content);

  it("approving resumes the run: the model continues, then the task closes", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx);
      const model = mockModel(askThenFinish);
      const { run, waits } = drive(tx, runId, model, [
        ["approved", "אפשר לפתוח"],
        ["approved", null],
      ]);

      expect(await run()).toEqual({ kind: "finished" });

      // Paused twice: on the PR request, then before finishing.
      expect(waits).toHaveLength(2);
      // After the first approval the model ran again and saw the decision.
      expect(model.doGenerateCalls).toHaveLength(2);
      const prompt = JSON.stringify(model.doGenerateCalls[1]!.prompt);
      expect(prompt).toContain("Approved");
      expect(prompt).toContain("אפשר לפתוח");

      expect(await state(tx, runId)).toEqual({
        run: "succeeded",
        agent: "done",
        task: "done",
      });
      expect(await log(tx, runId)).toEqual(
        expect.arrayContaining([
          "אושר: מבקש לפתוח PR ב-GitHub (כלי חיצוני). הערה: אפשר לפתוח",
          "המשימה אושרה והושלמה.",
        ]),
      );
    });
  });

  it("rejecting stops the run: the model is not called again", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx);
      const model = mockModel(askThenFinish);
      const { run, waits } = drive(tx, runId, model, [
        ["rejected", "לא עכשיו"],
      ]);

      expect(await run()).toEqual({ kind: "stopped", reason: "stopped" });

      expect(waits).toHaveLength(1);
      expect(model.doGenerateCalls).toHaveLength(1);
      expect(await state(tx, runId)).toMatchObject({
        run: "stopped",
        agent: "stopped",
      });
      expect((await log(tx, runId)).at(-1)).toBe(
        "נדחה: מבקש לפתוח PR ב-GitHub (כלי חיצוני). הערה: לא עכשיו הריצה נעצרה.",
      );
      const [r] = await tx`
        select error from public.agent_runs where id = ${runId}`;
      expect(r).toEqual({ error: "approval_rejected" });
    });
  });

  it("rejecting a final answer stops the run and the task waits for a person", async () => {
    await rollback(async (tx) => {
      const { runId } = await agentOn150(tx);
      const model = mockModel([{ text: "סיימתי" }]);
      const { run } = drive(tx, runId, model, [["rejected", "חסרים פרטים"]]);

      expect(await run()).toEqual({ kind: "stopped", reason: "stopped" });
      expect(await state(tx, runId)).toEqual({
        run: "stopped",
        agent: "stopped",
        task: "in_progress",
      });
    });
  });
});
