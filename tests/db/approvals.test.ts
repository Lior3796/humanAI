/**
 * The approvals queue and decisions (screen 11) against the seeded database.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadApprovals } from "@/db/approvals";
import { decideApprovalTx } from "@/lib/agents/decide";
import type { Decision } from "@/lib/agents/runs";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

/** The one decision path (`lib/agents/decide.ts`), as the API calls it. */
const decideApproval = (
  tx: Tx,
  userId: string,
  approvalId: string,
  decision: Decision,
  note: string | null,
) => decideApprovalTx(tx, { userId, approvalId, decision, note });

/** The run log lines of the run an approval paused. */
const runLog = (tx: Tx, approvalId: string) =>
  tx<{ content: string }[]>`
    select s.content from public.run_steps s
    join public.approvals p on p.run_id = s.run_id
    where p.id = ${approvalId} order by s.seq`.then((rows) =>
    rows.map((r) => r.content),
  );

describe.skipIf(!url)("approvals data", () => {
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

  /** The pending approval on a task, by task number. */
  async function pendingOn(tx: Tx, taskNumber: number) {
    const [row] = await tx<{ id: string }[]>`
      select p.id from public.approvals p
      join public.tasks t on t.id = p.task_id
      where t.number = ${taskNumber} and p.status = 'pending'`;
    return row!.id;
  }

  /** Task, agent and run state of a task, by number. */
  async function stateOf(tx: Tx, taskNumber: number) {
    const [row] = await tx`
      select t.status as task, a.status as agent, r.status as run,
             r.finished_at is not null as "runFinished"
      from public.tasks t
      join public.agents a on a.id = t.assignee_agent_id
      left join public.approvals p on p.task_id = t.id
      left join public.agent_runs r on r.id = p.run_id
      where t.number = ${taskNumber}
      order by p.created_at desc
      limit 1`;
    return row;
  }

  it("ליאור sees the three pending requests, newest first", async () => {
    const d = await as(USERS.lior, (tx) => loadApprovals(tx, USERS.lior));
    expect(d).not.toBeNull();
    if (!d) return;
    expect(d.workspace.name).toBe("SOLID");
    expect(d.canDecide).toBe(true);
    expect(
      d.pending.map((a) => [a.taskNumber, a.agentName, a.costUsd]),
    ).toEqual([
      [147, "סוכן תוכן", "1.92"],
      [142, "סוכן מחקר", "0.40"],
      [156, "סוכן קוד", "0.12"],
    ]);
    expect(d.pending[0]).toMatchObject({
      kind: "complete_task",
      summary: "מבקש לסמן את המשימה כהושלמה",
      details: "landing-page.md · 1,240 מילים",
      taskTitle: "כתיבת דף נחיתה",
      decidedAtMs: null,
    });
    expect(d.rejected).toEqual([]);
    // #139 was approved by דנה 20 minutes before the seed ran.
    expect(d.approvedToday.every((a) => a.taskNumber === 139)).toBe(true);
    expect(d.approvedToday[0]?.decidedByName ?? "דנה").toBe("דנה");
  });

  it("never shows another workspace's approvals", async () => {
    const solid = await as(USERS.lior, (tx) => loadApprovals(tx, USERS.lior));
    expect(solid?.pending.some((a) => a.summary === "Acme approval")).toBe(
      false,
    );
    const acme = await as(USERS.omer, (tx) => loadApprovals(tx, USERS.omer));
    expect(acme?.pending.map((a) => a.summary)).toEqual(["Acme approval"]);
  });

  it("returns null for a user with no workspace", async () => {
    expect(
      await as(USERS.stranger, (tx) => loadApprovals(tx, USERS.stranger)),
    ).toBeNull();
  });

  it("approving a close request closes the task and ends the run", async () => {
    await as(USERS.lior, async (tx) => {
      const id = await pendingOn(tx, 147);
      const result = await decideApproval(
        tx,
        USERS.lior,
        id,
        "approved",
        "מעולה",
      );
      expect(result).toMatchObject({
        status: "ok",
        approval: {
          id,
          status: "approved",
          decidedByName: "ליאור",
          note: "מעולה",
        },
      });
      if (result.status === "ok") expect(result.runId).toBeTruthy();
      expect(await stateOf(tx, 147)).toEqual({
        task: "done",
        agent: "done",
        run: "succeeded",
        runFinished: true,
      });
      expect((await runLog(tx, id)).at(-1)).toBe(
        "המשימה אושרה והושלמה. הערה: מעולה",
      );
      const d = await loadApprovals(tx, USERS.lior);
      expect(d?.pending.map((a) => a.taskNumber)).toEqual([142, 156]);
      expect(d?.approvedToday[0]?.taskNumber).toBe(147);
    });
  });

  it("approving an external action resumes the agent", async () => {
    await as(USERS.lior, async (tx) => {
      const id = await pendingOn(tx, 156);
      await decideApproval(tx, USERS.lior, id, "approved", null);
      expect(await stateOf(tx, 156)).toEqual({
        task: "in_progress",
        agent: "running",
        run: "running",
        runFinished: false,
      });
      expect((await runLog(tx, id)).at(-1)).toBe(
        "אושר: מבקש לפתוח PR ב-GitHub (כלי חיצוני).",
      );
      // The decision is in the model's conversation, for when the run continues.
      const [run] = await tx<{ messages: { content: string }[] }[]>`
        select r.messages from public.agent_runs r
        join public.approvals p on p.run_id = r.id where p.id = ${id}`;
      expect(run!.messages.at(-1)!.content).toContain("Approved:");
    });
  });

  it("a decision already applied is not applied twice", async () => {
    await as(USERS.lior, async (tx) => {
      const { applyApprovalDecision } = await import("@/lib/agents/engine");
      const id = await pendingOn(tx, 156);
      await decideApproval(tx, USERS.lior, id, "approved", null);
      const before = await runLog(tx, id);
      // What the waiting Inngest function does when the event arrives.
      expect(await applyApprovalDecision(tx, id)).toEqual({ resume: true });
      expect(await runLog(tx, id)).toEqual(before);
    });
  });

  it("rejecting stops the agent and its run", async () => {
    await as(USERS.lior, async (tx) => {
      const id = await pendingOn(tx, 147);
      const result = await decideApproval(
        tx,
        USERS.lior,
        id,
        "rejected",
        "תקצר את הכותרת",
      );
      expect(result).toMatchObject({
        status: "ok",
        approval: { status: "rejected", note: "תקצר את הכותרת" },
      });
      expect(await stateOf(tx, 147)).toEqual({
        task: "in_progress",
        agent: "stopped",
        run: "stopped",
        runFinished: true,
      });
      expect((await runLog(tx, id)).at(-1)).toBe(
        "נדחה: מבקש לסמן את המשימה כהושלמה. הערה: תקצר את הכותרת הריצה נעצרה.",
      );
      if (result.status === "ok") expect(result.runStopped).toBe(true);
      const d = await loadApprovals(tx, USERS.lior);
      expect(d?.rejected.map((a) => a.taskNumber)).toEqual([147]);
    });
  });

  it("a request is decided once", async () => {
    await as(USERS.lior, async (tx) => {
      const id = await pendingOn(tx, 142);
      await decideApproval(tx, USERS.lior, id, "approved", null);
      expect(
        await decideApproval(tx, USERS.lior, id, "rejected", null),
      ).toEqual({ status: "already_decided" });
    });
  });

  it("viewers and other workspaces cannot decide", async () => {
    const id = await as(USERS.lior, (tx) => pendingOn(tx, 147));

    const viewer = await as(USERS.roni, async (tx) => {
      const d = await loadApprovals(tx, USERS.roni);
      expect(d?.canDecide).toBe(false);
      const result = await decideApproval(tx, USERS.roni, id, "approved", null);
      // RLS also ignores a direct update from a viewer.
      const updated = await tx`
        update public.approvals set status = 'approved', decided_at = now()
        where id = ${id} returning id`;
      return { result, updated: updated.length };
    });
    expect(viewer).toEqual({ result: { status: "forbidden" }, updated: 0 });

    const other = await as(USERS.omer, (tx) =>
      decideApproval(tx, USERS.omer, id, "approved", null),
    );
    expect(other).toEqual({ status: "not_found" });
  });
});
