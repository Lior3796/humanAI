/**
 * The run page's data (screen 09) against the seeded database: run #3 of
 * סוכן מחקר on task #142.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadRunView } from "@/db/run-view";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
};
const RUN = "50000000-0000-4000-8000-000000000142";
const SUB_RUN = "50000000-0000-4000-8000-000000001422";
const SOLID = "10000000-0000-4000-8000-000000000001";

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("run view data", () => {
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

  it("run #3 of סוכן מחקר matches the seeded rows", async () => {
    const d = await as(USERS.lior, (tx) => loadRunView(tx, USERS.lior, RUN));
    expect(d).not.toBeNull();
    if (!d) return;

    expect(d.run).toMatchObject({
      number: 3,
      status: "running",
      agentName: "סוכן מחקר",
      taskNumber: 142,
      taskTitle: "מחקר מתחרים בשוק",
      // 0.38 + sub-agent runs 0.12 + 0.22 + 0.04 (depth 2) + 0.08.
      costUsd: 0.84,
      inputTokens: 48210,
      outputTokens: 6904,
      budgetUsd: 3,
    });
    expect(d.steps.map((s) => s.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(d.steps[1]).toMatchObject({
      kind: "tool",
      toolName: "create_subtask",
      content: 'create_subtask("איסוף רשימת מתחרים")',
    });
    // Direct sub-agents only; ניתוח מחירונים is one level further down.
    expect(d.subagents.map((s) => [s.agentName, s.status])).toEqual([
      ["איסוף רשימה", "succeeded"],
      ["השוואת מחירים", "running"],
      ["סקירת פיצ׳רים", "running"],
    ]);
    expect(d.artifacts.map((a) => a.name)).toEqual(["competitors.md"]);
    expect(d.pendingApprovalId).not.toBeNull();
    expect(d.canControl).toBe(true);
  });

  it("a sub-agent's run shows its own sub-agent and the root task", async () => {
    const d = await as(USERS.lior, (tx) =>
      loadRunView(tx, USERS.lior, SUB_RUN),
    );
    expect(d?.run).toMatchObject({
      agentName: "השוואת מחירים",
      taskNumber: 142,
      costUsd: 0.26,
    });
    expect(d?.subagents.map((s) => s.agentName)).toEqual(["ניתוח מחירונים"]);
  });

  it("a new step is in the log on the next read", async () => {
    const d = await as(USERS.lior, async (tx) => {
      await tx`
        insert into public.run_steps (workspace_id, run_id, seq, kind, content)
        values (${SOLID}, ${RUN}, 10, 'thought', 'צעד חדש')
      `;
      return loadRunView(tx, USERS.lior, RUN);
    });
    expect(d?.steps.at(-1)).toMatchObject({ seq: 10, content: "צעד חדש" });
  });

  it("viewers see the run but may not control it", async () => {
    const d = await as(USERS.roni, (tx) => loadRunView(tx, USERS.roni, RUN));
    expect(d?.run.number).toBe(3);
    expect(d?.canControl).toBe(false);
  });

  it("another workspace cannot see the run", async () => {
    const d = await as(USERS.omer, (tx) => loadRunView(tx, USERS.omer, RUN));
    expect(d).toBeNull();
  });
});
