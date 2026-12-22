import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AgentsSkeleton, AgentsView } from "@/components/agents/agents-view";
import { loadAgentsForCurrentUser } from "@/lib/agents/load";
import { agentsQueryKey } from "@/lib/agents/query";

// Screen 12 (design/screens/12-agents.html). The data is read on the server
// and handed to TanStack Query, which refetches it from /api/agents.
export default function AgentsPage() {
  return (
    <Suspense fallback={<AgentsSkeleton />}>
      <PrefetchedAgents />
    </Suspense>
  );
}

async function PrefetchedAgents() {
  await io();
  const result = await loadAgentsForCurrentUser();
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "no_workspace") redirect("/onboarding");

  const queryClient = new QueryClient();
  queryClient.setQueryData(agentsQueryKey, result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AgentsView />
    </HydrationBoundary>
  );
}
