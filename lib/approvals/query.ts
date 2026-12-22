import { queryOptions } from "@tanstack/react-query";
import type { ApprovalItemData, ApprovalsData, Decision } from "@/db/approvals";

export const approvalsQueryKey = ["approvals"] as const;

async function fetchApprovals(): Promise<ApprovalsData> {
  const res = await fetch("/api/approvals", { cache: "no-store" });
  if (!res.ok) throw new Error(`Approvals request failed: ${res.status}`);
  return (await res.json()) as ApprovalsData;
}

/** Shared by the server prefetch and the client view. */
export const approvalsQuery = queryOptions({
  queryKey: approvalsQueryKey,
  queryFn: fetchApprovals,
  staleTime: 30_000,
});

/** POST /api/approvals/:id. Throws with the server's error code on failure. */
export async function postDecision(input: {
  id: string;
  decision: Decision;
  note: string;
}): Promise<ApprovalItemData> {
  const res = await fetch(`/api/approvals/${input.id}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ decision: input.decision, note: input.note }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    approval?: ApprovalItemData;
    error?: string;
  };
  if (!res.ok || !body.approval) throw new Error(body.error ?? "unknown");
  return body.approval;
}
