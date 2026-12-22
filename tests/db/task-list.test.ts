/**
 * The list view's data (screen 06) against the seeded database.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadTaskList } from "@/db/task-list";
import { DEFAULT_SORT, sortTasks } from "@/lib/task-list/format";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};
const Q1 = "20000000-0000-4000-8000-000000000001";
const ACME_PROJECT = "20000000-0000-4000-8000-000000000011";

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("task list data", () => {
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

  it("שיווק Q1: the top-level tasks with assignee, priority and AI cost", async () => {
    const d = await as(USERS.lior, (tx) => loadTaskList(tx, USERS.lior, Q1));
    expect(d).not.toBeNull();
    if (!d) return;

    expect(d.workspace.name).toBe("SOLID");
    expect(d.project).toEqual({ id: Q1, name: "שיווק Q1" });
    // Sub-tasks of #142 (157-159) are not rows.
    expect(d.tasks.map((t) => t.number)).toEqual([
      138, 139, 140, 142, 147, 149, 150, 151, 153, 155,
    ]);

    const byNumber = new Map(d.tasks.map((t) => [t.number, t]));
    expect(byNumber.get(138)).toMatchObject({
      title: "לסגור הצעת מחיר ללקוח",
      status: "in_progress",
      priority: "high",
      dueDate: d.today,
      assigneeKind: "human",
      assigneeName: "ליאור",
      costUsd: null,
    });
    // Sub-agent runs count toward #142: 0.38 + 0.12 + 0.22 + 0.04 + 0.08.
    expect(byNumber.get(142)).toMatchObject({
      assigneeKind: "agent",
      assigneeName: "סוכן מחקר",
      costUsd: 0.84,
    });
    expect(byNumber.get(147)?.costUsd).toBe(1.92);
    expect(byNumber.get(151)?.costUsd).toBe(0.31);
    expect(byNumber.get(139)?.costUsd).toBe(0.66);

    // The design's default order: due date, done tasks last.
    expect(sortTasks(d.tasks, DEFAULT_SORT).map((t) => t.number)).toEqual([
      138, 142, 147, 149, 150, 151, 153, 155, 139, 140,
    ]);
  });

  it("a non-UUID id (the sidebar's demo link) opens the first project", async () => {
    const d = await as(USERS.lior, (tx) =>
      loadTaskList(tx, USERS.lior, "marketing-q1"),
    );
    expect(d?.project).toEqual({ id: Q1, name: "שיווק Q1" });
  });

  it("never opens another workspace's project", async () => {
    const d = await as(USERS.lior, (tx) =>
      loadTaskList(tx, USERS.lior, ACME_PROJECT),
    );
    expect(d).toBeNull();
    const own = await as(USERS.omer, (tx) =>
      loadTaskList(tx, USERS.omer, ACME_PROJECT),
    );
    expect(own?.tasks.map((t) => t.title)).toEqual(["Acme secret roadmap"]);
  });

  it("returns null for a user with no workspace", async () => {
    const d = await as(USERS.stranger, (tx) =>
      loadTaskList(tx, USERS.stranger, Q1),
    );
    expect(d).toBeNull();
  });
});
