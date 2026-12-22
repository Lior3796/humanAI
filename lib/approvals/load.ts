import "server-only";
import {
  decideApproval,
  loadApprovals,
  type ApprovalItemData,
  type ApprovalsData,
} from "@/db/approvals";
import { asUser, currentUserId } from "@/lib/db/as-user";
import { notifyRunOfDecision } from "./decide";
import { normalizeNote, parseDecision } from "./format";

export type ApprovalsResult =
  | { status: "ok"; data: ApprovalsData }
  | { status: "signed_out" }
  | { status: "no_workspace" };

/** The approvals queue for the signed-in user, read under RLS. */
export async function loadApprovalsForCurrentUser(): Promise<ApprovalsResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) => loadApprovals(tx, userId));
  return data ? { status: "ok", data } : { status: "no_workspace" };
}

export type DecideForUserResult =
  | { status: "ok"; approval: ApprovalItemData }
  | {
      status:
        | "invalid"
        | "signed_out"
        | "no_workspace"
        | "forbidden"
        | "not_found"
        | "already_decided";
    };

/** Approves or rejects one approval as the signed-in user, under RLS. */
export async function decideForCurrentUser(
  approvalId: string,
  body: { decision?: unknown; note?: unknown } | null,
): Promise<DecideForUserResult> {
  const decision = parseDecision(body?.decision);
  if (!decision || !/^[0-9a-f-]{36}$/i.test(approvalId)) {
    return { status: "invalid" };
  }
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };

  const result = await asUser(userId, (tx) =>
    decideApproval(tx, userId, approvalId, decision, normalizeNote(body?.note)),
  );
  if (result.status !== "ok") return result;

  await notifyRunOfDecision({
    approvalId,
    runId: result.runId,
    decision,
    note: result.approval.note,
  });
  return { status: "ok", approval: result.approval };
}
