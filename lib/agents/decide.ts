import {
  loadApprovalItem,
  membershipOf,
  type ApprovalItemData,
} from "@/db/approvals";
import { applyApprovalDecision, stopRunOnRejection } from "./engine";
import { decideApprovalRow, type Decision } from "./runs";
import type { Sql } from "./sql";

export type DecideTxResult =
  | {
      status: "ok";
      approval: ApprovalItemData;
      /** The run the approval paused, or null. */
      runId: string | null;
      /** The run was stopped by a rejection (its Inngest function must be cancelled). */
      runStopped: boolean;
    }
  | { status: "no_workspace" | "forbidden" | "not_found" | "already_decided" };

/**
 * A person's decision on an agent's request (screen 11), in one transaction.
 * Pass a connection under RLS (`asUser`), so the database checks the user may
 * write in the workspace.
 *
 * The engine owns the run and agent state:
 * - approved: `applyApprovalDecision` runs right away. An approved "close task"
 *   finishes the task, run and agent; anything else puts the run back to
 *   running, with the decision in the model's conversation. The Inngest
 *   function waiting on the approval then continues it (applying again is a
 *   no-op).
 * - rejected: `stopRunOnRejection` stops the run and its agent, with the
 *   rejection and note in the run log.
 *
 * Afterwards a task still waiting for approval goes back to "in progress"
 * (an approved "close task" is done instead, also when it has no run).
 */
export async function decideApprovalTx(
  sql: Sql,
  {
    userId,
    approvalId,
    decision,
    note,
  }: {
    userId: string;
    approvalId: string;
    decision: Decision;
    note: string | null;
  },
): Promise<DecideTxResult> {
  const me = await membershipOf(sql, userId);
  if (!me) return { status: "no_workspace" };
  if (me.role === "viewer") return { status: "forbidden" };

  const [current] = await sql<
    { kind: string; status: string; taskId: string; runId: string | null }[]
  >`
    select kind, status, task_id as "taskId", run_id as "runId"
    from public.approvals
    where id = ${approvalId} and workspace_id = ${me.workspaceId}
    for update
  `;
  if (!current) return { status: "not_found" };
  if (current.status !== "pending") return { status: "already_decided" };

  const saved = await decideApprovalRow(sql, {
    approvalId,
    decision,
    note,
    userId,
  });
  if (!saved) return { status: "already_decided" };

  let runStopped = false;
  if (current.runId) {
    if (decision === "approved") await applyApprovalDecision(sql, approvalId);
    else runStopped = await stopRunOnRejection(sql, approvalId);
  }

  if (decision === "approved" && current.kind === "complete_task") {
    await sql`
      update public.tasks set status = 'done', updated_at = now()
      where id = ${current.taskId} and status <> 'done'
    `;
  } else {
    await sql`
      update public.tasks set status = 'in_progress', updated_at = now()
      where id = ${current.taskId} and status = 'awaiting_approval'
    `;
  }

  const approval = await loadApprovalItem(sql, me.workspaceId, approvalId);
  return {
    status: "ok",
    approval: approval!,
    runId: current.runId,
    runStopped,
  };
}
