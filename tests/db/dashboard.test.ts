/**
 * The dashboard's numbers (screen 03) against the seeded database.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadDashboard } from "@/db/dashboard";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  dana: "00000000-0000-4000-8000-000000000002", // SOLID admin
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};
const SOLID = "10000000-0000-4000-8000-000000000001";

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("dashboard data", () => {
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

  it("ליאור in SOLID: the cards match the seeded rows", async () => {
    const d = await as(USERS.lior, (tx) => loadDashboard(tx, USERS.lior));
    expect(d).not.toBeNull();
    if (!d) return;

    expect(d.user.displayName).toBe("ליאור");
    expect(d.workspace).toEqual({ name: "SOLID", monthlyBudgetUsd: 500 });

    // Open top-level tasks assigned to ליאור or to agents ליאור created.
    expect(d.myTasks.map((t) => t.number)).toEqual([138, 142, 150, 155]);
    expect(d.myTasksDueToday).toBe(1);
    expect(d.myTasks[0]).toMatchObject({
      title: "לסגור הצעת מחיר ללקוח",
      status: "in_progress",
      dueDate: d.today,
      assigneeKind: "human",
      assigneeName: "ליאור",
    });
    expect(d.myTasks[1]).toMatchObject({
      assigneeKind: "agent",
      assigneeName: "סוכן מחקר",
      agentStatus: "running",
    });

    // Main agents: 142, 151 running; 147, 156 awaiting approval; 155 idle.
    expect(d.activeAgents).toBe(5);
    expect(d.runningAgents).toBe(2);

    expect(
      d.pendingApprovals.map((a) => [a.taskNumber, a.agentName, a.costUsd]),
    ).toEqual([
      [147, "סוכן תוכן", "1.92"],
      [142, "סוכן מחקר", "0.40"],
      [156, "סוכן קוד", "0.12"],
    ]);

    // 0.38 + 0.12 + 0.22 + 0.04 + 0.08 + 0.31 + 1.92 + 0.12 + 0.66
    expect(d.monthCostUsd).toBeCloseTo(3.85, 2);

    expect(d.activity).toHaveLength(3);
    expect(d.activity.map((a) => a.atMs)).toEqual(
      [...d.activity.map((a) => a.atMs)].sort((a, b) => b - a),
    );
    expect(d.activity.every((a) => a.atMs <= d.nowMs)).toBe(true);
    expect(d.activity[0]).toMatchObject({
      kind: "approval_decided",
      actorKind: "human",
      actorName: "דנה",
      taskNumber: 139,
      decision: "approved",
    });
  });

  it("the cards match independent counts over the whole workspace", async () => {
    const [expected] = await sql<
      { approvals: number; cost: number; active: number; running: number }[]
    >`
      select
        (select count(*)::int from public.approvals
          where workspace_id = ${SOLID} and status = 'pending') as approvals,
        (select sum(cost_usd)::float8 from public.agent_runs
          where workspace_id = ${SOLID}
            and created_at >= date_trunc('month', now())) as cost,
        (select count(*)::int from public.agents
          where workspace_id = ${SOLID} and parent_agent_id is null
            and status not in ('done', 'stopped', 'failed')) as active,
        (select count(*)::int from public.agents
          where workspace_id = ${SOLID} and parent_agent_id is null
            and status = 'running') as running`;

    const d = await as(USERS.dana, (tx) => loadDashboard(tx, USERS.dana));
    expect(d?.pendingApprovals).toHaveLength(expected.approvals);
    expect(d?.monthCostUsd).toBeCloseTo(expected.cost, 4);
    expect(d?.activeAgents).toBe(expected.active);
    expect(d?.runningAgents).toBe(expected.running);
  });

  it("each user sees only their own workspace", async () => {
    const d = await as(USERS.omer, (tx) => loadDashboard(tx, USERS.omer));
    expect(d?.workspace.name).toBe("Acme");
    expect(d?.myTasks.map((t) => t.title)).toEqual(["Acme secret roadmap"]);
    expect(d?.pendingApprovals).toHaveLength(1);
    expect(d?.monthCostUsd).toBeCloseTo(0.5, 2);
    expect(d?.activeAgents).toBe(1);

    // Asking for another user's dashboard under RLS shows nothing of theirs.
    expect(
      await as(USERS.omer, (tx) => loadDashboard(tx, USERS.lior)),
    ).toBeNull();
  });

  it("a user with no workspace gets null", async () => {
    expect(
      await as(USERS.stranger, (tx) => loadDashboard(tx, USERS.stranger)),
    ).toBeNull();
  });
});
