/**
 * The "new agent" wizard (screen 08) against the seeded database: loading the
 * form, creating the agent, assigning it and queuing its first run.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { createAgentForTask, loadAgentForm } from "@/db/create-agent";
import type { CreateAgentInput } from "@/lib/agents/wizard";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
};
const SOLID = "10000000-0000-4000-8000-000000000001";
const TASK_150 = "30000000-0000-4000-8000-000000000150"; // ליאור's, no agent

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

const input: CreateAgentInput = {
  template: "research",
  instructions: "מפה 5 ספקים",
  model: "Claude Sonnet",
  budgetUsd: 2.5,
  approvalPolicy: "before_finish",
  maxDepth: 2,
  tools: ["web_search", "save_artifact", "spawn_agent"],
};

describe.skipIf(!url)("create agent data", () => {
  const sql = postgres(url ?? "", { prepare: false, onnotice: () => {} });
  afterAll(() => sql.end());

  async function as<T>(user: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    let result: T | undefined;
    await sql
      .begin(async (tx) => {
        const claims = JSON.stringify({ sub: user, role: "authenticated" });
        await tx`select set_config('request.jwt.claims', ${claims}, true)`;
        await tx`set local role authenticated`;
        result = await fn(tx);
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
    return result as T;
  }

  it("loads the task and SOLID's limits", async () => {
    const d = await as(USERS.lior, (tx) => loadAgentForm(tx, USERS.lior, 150));
    expect(d).toEqual({
      task: { id: TASK_150, number: 150, title: "שיחת היכרות עם ספק" },
      limits: { maxRunBudgetUsd: 3, maxAgentDepth: 3 },
      canEdit: true,
      hasAgent: false,
    });
    const t142 = await as(USERS.lior, (tx) =>
      loadAgentForm(tx, USERS.lior, 142),
    );
    expect(t142?.hasAgent).toBe(true);
  });

  it("hides another workspace's task", async () => {
    expect(
      await as(USERS.omer, (tx) => loadAgentForm(tx, USERS.omer, 150)),
    ).toBeNull();
    expect(
      await as(USERS.omer, (tx) =>
        createAgentForTask(tx, USERS.omer, 150, input),
      ),
    ).toEqual({ status: "not_found" });
  });

  it("creates the agent, assigns it and queues its first run", async () => {
    const out = await as(USERS.lior, async (tx) => {
      const created = await createAgentForTask(tx, USERS.lior, 150, input);
      if (created.status !== "ok") return { created };
      const [agent] = await tx`
        select name, template, model, instructions, tools, approval_policy,
               budget_usd::float8 as budget, depth, max_depth, status, created_by
        from public.agents where id = ${created.agentId}`;
      const [task] = await tx`
        select assignee_agent_id, assignee_user_id from public.tasks where id = ${TASK_150}`;
      const [run] = await tx`
        select agent_id, task_id, run_number, status, trigger,
               budget_usd::float8 as budget, created_by
        from public.agent_runs where id = ${created.runId}`;
      return { created, agent, task, run };
    });

    expect(out.created).toMatchObject({ status: "ok", runNumber: 1 });
    if (out.created.status !== "ok") return;
    expect(out.agent).toEqual({
      name: "סוכן מחקר",
      template: "research",
      model: "Claude Sonnet",
      instructions: "מפה 5 ספקים",
      tools: ["web_search", "save_artifact", "spawn_agent"],
      approval_policy: "before_finish",
      budget: 2.5,
      depth: 0,
      max_depth: 2,
      status: "idle",
      created_by: USERS.lior,
    });
    // A task is done by a person or an agent, never both.
    expect(out.task).toEqual({
      assignee_agent_id: out.created.agentId,
      assignee_user_id: null,
    });
    expect(out.run).toEqual({
      agent_id: out.created.agentId,
      task_id: TASK_150,
      run_number: 1,
      status: "queued",
      trigger: "assigned",
      budget: 2.5,
      created_by: USERS.lior,
    });
  });

  it("refuses a task that already has an agent", async () => {
    expect(
      await as(USERS.lior, (tx) =>
        createAgentForTask(tx, USERS.lior, 142, input),
      ),
    ).toEqual({ status: "has_agent" });
  });

  it("keeps the budget and depth within the workspace's limits", async () => {
    expect(
      await as(USERS.lior, (tx) =>
        createAgentForTask(tx, USERS.lior, 150, { ...input, budgetUsd: 5 }),
      ),
    ).toEqual({ status: "over_limit", field: "budget" });
    expect(
      await as(USERS.lior, (tx) =>
        createAgentForTask(tx, USERS.lior, 150, { ...input, maxDepth: 4 }),
      ),
    ).toEqual({ status: "over_limit", field: "depth" });
  });

  it("viewers cannot add an agent, in the app or past it", async () => {
    const d = await as(USERS.roni, (tx) => loadAgentForm(tx, USERS.roni, 150));
    expect(d?.canEdit).toBe(false);
    expect(
      await as(USERS.roni, (tx) =>
        createAgentForTask(tx, USERS.roni, 150, input),
      ),
    ).toEqual({ status: "forbidden" });

    // RLS refuses the insert even without the app's role check.
    await expect(
      as(
        USERS.roni,
        (tx) =>
          tx`insert into public.agents (workspace_id, task_id, name, model)
             values (${SOLID}, ${TASK_150}, 'x', 'GPT')`,
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
