import type postgres from "postgres";

import type { Approval } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type ApprovalItemData = {
  id: string;
  kind: Approval["kind"];
  status: Approval["status"];
  /** e.g. "מבקש לסמן את המשימה כהושלמה" */
  summary: string;
  /** e.g. "landing-page.md · 1,240 מילים", or null. */
  details: string | null;
  agentName: string;
  taskNumber: number;
  taskTitle: string;
  /** e.g. "1.92" */
  costUsd: string;
  createdAtMs: number;
  /** Set once decided. */
  decidedAtMs: number | null;
  decidedByName: string | null;
  note: string | null;
};

export type ApprovalsData = {
  workspace: { name: string };
  /** The database clock, so relative times render the same on server and client. */
  nowMs: number;
  /** Owners, admins and members decide; viewers only look. */
  canDecide: boolean;
  /** Newest first. */
  pending: ApprovalItemData[];
  /** Approved today (database date), newest decision first. */
  approvedToday: ApprovalItemData[];
  /** All rejected, newest decision first. */
  rejected: ApprovalItemData[];
};

type Membership = { workspaceId: string; workspaceName: string; role: string };

async function firstMembership(
  sql: Sql,
  userId: string,
): Promise<Membership | undefined> {
  const [me] = await sql<Membership[]>`
    select m.workspace_id as "workspaceId", w.name as "workspaceName", m.role
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = ${userId}
    order by m.created_at, m.id
    limit 1
  `;
  return me;
}

async function items(
  sql: Sql,
  workspaceId: string,
  where: "pending" | "approved_today" | "rejected" | { id: string },
): Promise<ApprovalItemData[]> {
  const filter =
    typeof where === "object"
      ? sql`p.id = ${where.id}`
      : where === "pending"
        ? sql`p.status = 'pending'`
        : where === "approved_today"
          ? sql`p.status = 'approved' and p.decided_at >= current_date`
          : sql`p.status = 'rejected'`;
  const rows = await sql<ApprovalItemData[]>`
    select
      p.id,
      p.kind,
      p.status,
      p.summary,
      p.details,
      a.name as "agentName",
      t.number as "taskNumber",
      t.title as "taskTitle",
      to_char(p.cost_usd, 'FM999990.00') as "costUsd",
      (extract(epoch from p.created_at) * 1000)::float8 as "createdAtMs",
      (extract(epoch from p.decided_at) * 1000)::float8 as "decidedAtMs",
      d.display_name as "decidedByName",
      p.note
    from public.approvals p
    join public.agents a on a.id = p.agent_id
    join public.tasks t on t.id = p.task_id
    left join public.members d
      on d.user_id = p.decided_by and d.workspace_id = p.workspace_id
    where p.workspace_id = ${workspaceId} and ${filter}
    order by coalesce(p.decided_at, p.created_at) desc, p.id
  `;
  return [...rows];
}

/**
 * Loads the approvals queue (screen 11) for one user, in the user's first
 * workspace. Returns null when the user has no workspace. Runs under the
 * caller's role, so with RLS it only reads the user's workspace.
 */
export async function loadApprovals(
  sql: Sql,
  userId: string,
): Promise<ApprovalsData | null> {
  const me = await firstMembership(sql, userId);
  if (!me) return null;
  const [[clock], pending, approvedToday, rejected] = await Promise.all([
    sql<{ nowMs: number }[]>`
      select (extract(epoch from now()) * 1000)::float8 as "nowMs"
    `,
    items(sql, me.workspaceId, "pending"),
    items(sql, me.workspaceId, "approved_today"),
    items(sql, me.workspaceId, "rejected"),
  ]);
  return {
    workspace: { name: me.workspaceName },
    nowMs: clock!.nowMs,
    canDecide: me.role !== "viewer",
    pending,
    approvedToday,
    rejected,
  };
}

export type Decision = "approved" | "rejected";

export type DecideResult =
  | {
      status: "ok";
      approval: ApprovalItemData;
      /** The run the decision belongs to; the agent engine resumes or stops it. */
      runId: string | null;
    }
  | { status: "no_workspace" | "forbidden" | "not_found" | "already_decided" };

/**
 * Records a human decision on a pending approval and applies it to the task,
 * agent and run, so the board and the run view agree right away:
 *
 * - approved, `complete_task`: task done, agent done, run succeeded.
 * - approved, any other kind: agent and run back to running (the run resumes).
 * - rejected: agent and run stopped.
 * - Otherwise a task in "awaiting approval" goes back to "in progress".
 *
 * The agent engine (#13) picks the decision up from the returned `runId`
 * (see `lib/approvals/decide.ts`).
 */
export async function decideApproval(
  sql: Sql,
  userId: string,
  approvalId: string,
  decision: Decision,
  note: string | null,
): Promise<DecideResult> {
  const me = await firstMembership(sql, userId);
  if (!me) return { status: "no_workspace" };
  if (me.role === "viewer") return { status: "forbidden" };

  const [current] = await sql<
    {
      kind: Approval["kind"];
      status: Approval["status"];
      taskId: string;
      agentId: string;
      runId: string | null;
    }[]
  >`
    select kind, status, task_id as "taskId", agent_id as "agentId", run_id as "runId"
    from public.approvals
    where id = ${approvalId} and workspace_id = ${me.workspaceId}
    for update
  `;
  if (!current) return { status: "not_found" };
  if (current.status !== "pending") return { status: "already_decided" };

  await sql`
    update public.approvals
    set status = ${decision}, decided_by = ${userId}, decided_at = now(), note = ${note}
    where id = ${approvalId}
  `;

  const closesTask = current.kind === "complete_task";
  if (decision === "approved") {
    await sql`
      update public.agents
      set status = ${closesTask ? "done" : "running"}
      where id = ${current.agentId}
    `;
    if (current.runId) {
      await sql`
        update public.agent_runs
        set status = ${closesTask ? "succeeded" : "running"},
            finished_at = ${closesTask ? sql`now()` : sql`finished_at`}
        where id = ${current.runId}
      `;
    }
  } else {
    await sql`update public.agents set status = 'stopped' where id = ${current.agentId}`;
    if (current.runId) {
      await sql`
        update public.agent_runs set status = 'stopped', finished_at = now()
        where id = ${current.runId}
      `;
    }
  }

  if (decision === "approved" && closesTask) {
    await sql`
      update public.tasks set status = 'done', updated_at = now()
      where id = ${current.taskId}
    `;
  } else {
    // The task no longer waits for anyone: the agent resumes, or a person takes over.
    await sql`
      update public.tasks set status = 'in_progress', updated_at = now()
      where id = ${current.taskId} and status = 'awaiting_approval'
    `;
  }

  const [approval] = await items(sql, me.workspaceId, { id: approvalId });
  return { status: "ok", approval: approval!, runId: current.runId };
}
