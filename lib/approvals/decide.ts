import "server-only";
import type { Decision } from "@/db/approvals";

export type RunDecisionEvent = {
  approvalId: string;
  /** The paused run, or null when the approval is not tied to a run. */
  runId: string | null;
  decision: Decision;
  /** "הערה לסוכן", sent with the decision. */
  note: string | null;
};

/**
 * Called after a decision is saved (the approval, task, agent and run rows are
 * already updated in the same request).
 *
 * The agent engine (#13) hooks in here: send an Inngest event such as
 * `agent/approval.decided` with this payload, so the paused run resumes on
 * "approved" and stops on "rejected". Until then the database update is the
 * whole effect.
 */
export async function notifyRunOfDecision(
  event: RunDecisionEvent,
): Promise<void> {
  void event;
}
