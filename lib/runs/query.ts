import { queryOptions } from "@tanstack/react-query";
import type { RunViewData } from "@/db/run-view";

export const runQueryKey = (runId: string) => ["run", runId] as const;

async function fetchRun(runId: string): Promise<RunViewData> {
  const res = await fetch(`/api/runs/${runId}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Run request failed: ${res.status}`);
  return (await res.json()) as RunViewData;
}

/** Shared by the server prefetch and the client view. */
export const runQuery = (runId: string) =>
  queryOptions({
    queryKey: runQueryKey(runId),
    queryFn: () => fetchRun(runId),
    staleTime: 5_000,
  });

async function post(url: string, body?: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? "unknown");
  return json;
}

/** "עצירה". */
export const postStopRun = (runId: string) => post(`/api/runs/${runId}/stop`);

/** "המשך": approves the approval the run waits for. */
export const postContinue = (approvalId: string) =>
  post(`/api/approvals/${approvalId}/decision`, { decision: "approved" });

/** "הרצה מחדש": a new run of the same agent; resolves to the new run's id. */
export async function postRerun(agentId: string): Promise<string> {
  const run = (await post(`/api/agents/${agentId}/runs`)) as { runId: string };
  return run.runId;
}
