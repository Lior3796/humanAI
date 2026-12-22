import { queryOptions } from "@tanstack/react-query";
import type { AgentTreeData } from "@/db/agent-tree";

export const agentTreeQueryKey = (taskNumber: number) =>
  ["agent-tree", taskNumber] as const;

/** Shared by the server prefetch and the client view. */
export const agentTreeQuery = (taskNumber: number) =>
  queryOptions({
    queryKey: agentTreeQueryKey(taskNumber),
    queryFn: async (): Promise<AgentTreeData> => {
      const res = await fetch(`/api/tasks/${taskNumber}/agents`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Agent tree request failed: ${res.status}`);
      return (await res.json()) as AgentTreeData;
    },
    staleTime: 10_000,
    // A running tree changes as sub-agents work: poll while anything is live.
    refetchInterval: (q) =>
      (q.state.data?.liveRunIds?.length ?? 0) > 0 ? 5_000 : false,
  });

/** POST "עצירת כל העץ". Throws with the server's error code on failure. */
export async function postStopTree(taskNumber: number): Promise<number> {
  const res = await fetch(`/api/tasks/${taskNumber}/agents/stop`, {
    method: "POST",
  });
  const body = (await res.json().catch(() => ({}))) as {
    stopped?: number;
    error?: string;
  };
  if (!res.ok) throw new Error(body.error ?? "unknown");
  return body.stopped ?? 0;
}
