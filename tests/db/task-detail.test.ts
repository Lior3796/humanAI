/**
 * Task detail (screen 07) against the seeded database: loading #142, inline
 * edits, comments and stopping agents.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import {
  addComment,
  loadTaskDetail,
  stopTaskAgents,
  updateTask,
} from "@/db/task-detail";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  dana: "00000000-0000-4000-8000-000000000002", // SOLID admin
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
};

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("task detail data", () => {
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

  it("#142 matches the seeded rows", async () => {
    const d = await as(USERS.lior, (tx) => loadTaskDetail(tx, USERS.lior, 142));
    expect(d).not.toBeNull();
    if (!d) return;

    expect(d.canEdit).toBe(true);
    expect(d.task).toMatchObject({
      number: 142,
      title: "מחקר מתחרים בשוק",
      status: "in_progress",
      priority: "high",
      projectName: "שיווק Q1",
      assignee: { kind: "agent", name: "סוכן מחקר" },
    });
    expect(d.task.description).toMatch(/^למפות 5 מתחרים/);
    // The seed sets dates relative to the day it ran: due the day after.
    const seeded = await sql<{ day: string }[]>`
      select created_at::date::text as day from public.comments
      where task_id = ${d.task.id} order by created_at limit 1`;
    expect(Date.parse(d.task.dueDate!) - Date.parse(seeded[0]!.day)).toBe(
      86_400_000,
    );

    // The rest of the "בעבודה" column.
    expect(d.peers.map((c) => c.number)).toEqual([138, 151]);

    expect(d.agent).toMatchObject({
      name: "סוכן מחקר",
      model: "Claude Sonnet",
      budgetUsd: 3,
      approvalPolicy: "before_finish",
      status: "running",
      subAgents: 3,
      steps: 9,
      runId: "50000000-0000-4000-8000-000000000142",
    });
    expect(d.agent?.costUsd).toBeCloseTo(0.84);

    expect(d.subtasks.map((s) => [s.title, s.status, s.assigneeKind])).toEqual([
      ["איסוף רשימת מתחרים", "done", "agent"],
      ["השוואת מחירים", "in_progress", "agent"],
      ["סקירת פיצ׳רים", "in_progress", "agent"],
    ]);
    expect(d.artifacts.map((a) => a.name)).toEqual([
      "competitors.md",
      "pricing-table.csv",
    ]);
    // "09:12" on the seed day, "DD.MM 09:12" after it.
    expect(d.comments.map((c) => [c.authorKind, c.authorName])).toEqual([
      ["human", "ליאור"],
      ["agent", "סוכן מחקר"],
    ]);
    expect(d.comments.map((c) => c.time.slice(-5))).toEqual(["09:12", "09:14"]);
    // Members by name, then the task's main agent.
    expect(d.assignees.map((a) => a.name)).toEqual([
      "דנה",
      "יוני",
      "ליאור",
      "רוני",
      "סוכן מחקר",
    ]);
  });

  it("returns null for another workspace's task or a missing one", async () => {
    // Acme's task #1 is invisible to SOLID; SOLID has no #1.
    expect(
      await as(USERS.lior, (tx) => loadTaskDetail(tx, USERS.lior, 1)),
    ).toBeNull();
    expect(
      await as(USERS.omer, (tx) => loadTaskDetail(tx, USERS.omer, 142)),
    ).toBeNull();
  });

  it("saves every inline field", async () => {
    const d = await as(USERS.dana, async (tx) => {
      const r = await updateTask(tx, USERS.dana, 142, {
        title: "מחקר מתחרים מעודכן",
        description: "תיאור חדש",
        status: "awaiting_approval",
        priority: "low",
        dueDate: "2027-01-15",
        assignee: { kind: "human", id: USERS.dana },
      });
      expect(r).toEqual({ status: "ok" });
      return loadTaskDetail(tx, USERS.dana, 142);
    });
    expect(d?.task).toMatchObject({
      title: "מחקר מתחרים מעודכן",
      description: "תיאור חדש",
      status: "awaiting_approval",
      priority: "low",
      dueDate: "2027-01-15",
      assignee: { kind: "human", id: USERS.dana, name: "דנה" },
    });
  });

  it("refuses assignees from outside the workspace", async () => {
    const r = await as(USERS.lior, (tx) =>
      updateTask(tx, USERS.lior, 142, {
        assignee: { kind: "human", id: USERS.omer },
      }),
    );
    expect(r).toEqual({ status: "invalid" });
  });

  it("adds a comment by the user", async () => {
    const d = await as(USERS.lior, async (tx) => {
      expect(await addComment(tx, USERS.lior, 142, "תגובה חדשה")).toEqual({
        status: "ok",
      });
      return loadTaskDetail(tx, USERS.lior, 142);
    });
    // The seeded comments are stamped 09:12 / 09:14 today, so before that time
    // a new one sorts first: find it by its text.
    expect(d?.comments.find((c) => c.body === "תגובה חדשה")).toMatchObject({
      authorKind: "human",
      authorName: "ליאור",
      body: "תגובה חדשה",
    });
  });

  it("stops the agent tree and its open runs", async () => {
    const rows = await as(USERS.lior, async (tx) => {
      expect(await stopTaskAgents(tx, USERS.lior, 142)).toEqual({
        status: "ok",
      });
      return tx<{ name: string; status: string; runs: string[] }[]>`
        select a.name, a.status, array_agg(r.status::text order by r.status) as runs
        from public.agents a
        left join public.agent_runs r on r.agent_id = a.id
        where a.task_id in (select id from public.tasks where number in (142, 157, 158, 159))
        group by a.id, a.name, a.status
        order by a.name
      `;
    });
    // The whole tree is stopped; the sub-agent that had finished stays done.
    expect(rows.map((r) => [r.name, r.status, r.runs])).toEqual([
      ["איסוף רשימה", "done", ["succeeded"]],
      ["השוואת מחירים", "stopped", ["stopped"]],
      ["ניתוח מחירונים", "stopped", ["stopped"]],
      ["סוכן מחקר", "stopped", ["stopped"]],
      ["סקירת פיצ׳רים", "stopped", ["stopped"]],
    ]);
  });

  it("viewers read but cannot edit, comment or stop", async () => {
    const d = await as(USERS.roni, (tx) => loadTaskDetail(tx, USERS.roni, 142));
    expect(d?.canEdit).toBe(false);
    for (const fn of [
      (tx: Tx) => updateTask(tx, USERS.roni, 142, { title: "x" }),
      (tx: Tx) => addComment(tx, USERS.roni, 142, "x"),
      (tx: Tx) => stopTaskAgents(tx, USERS.roni, 142),
    ]) {
      expect(await as(USERS.roni, fn)).toEqual({ status: "forbidden" });
    }
    // RLS refuses the write even without the app's role check.
    const updated = await as(
      USERS.roni,
      (tx) =>
        tx`update public.tasks set title = 'x' where number = 142 returning id`,
    );
    expect(updated).toHaveLength(0);
  });
});
