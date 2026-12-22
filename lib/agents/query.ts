import { queryOptions } from "@tanstack/react-query";
import type { AgentsData } from "@/db/agents";

export const agentsQueryKey = ["agents"] as const;

async function fetchAgents(): Promise<AgentsData> {
  const res = await fetch("/api/agents", { cache: "no-store" });
  if (!res.ok) throw new Error(`Agents request failed: ${res.status}`);
  return (await res.json()) as AgentsData;
}

/** Shared by the server prefetch and the client view. */
export const agentsQuery = queryOptions({
  queryKey: agentsQueryKey,
  queryFn: fetchAgents,
  staleTime: 30_000,
});
