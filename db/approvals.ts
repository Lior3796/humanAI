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

/** The user's role in their first workspace, or null without one. */
export async function membershipOf(
  sql: Sql,
  userId: string,
): Promise<{ workspaceId: string; role: string } | null> {
  const me = await firstMembership(sql, userId);
  return me ? { workspaceId: me.workspaceId, role: me.role } : null;
}

/** One approval as the queue shows it, or undefined. */
export async function loadApprovalItem(
  sql: Sql,
  workspaceId: string,
  approvalId: string,
): Promise<ApprovalItemData | undefined> {
  const [item] = await items(sql, workspaceId, { id: approvalId });
  return item;
}

/** A person's decision on a pending approval. */
export type Decision = Exclude<Approval["status"], "pending">;
