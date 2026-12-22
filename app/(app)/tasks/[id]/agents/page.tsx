import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  AgentTreeSkeleton,
  AgentTreeView,
} from "@/components/agent-tree/agent-tree-view";
import {
  loadAgentTreeForCurrentUser,
  parseTaskNumber,
} from "@/lib/agent-tree/load";
import { agentTreeQueryKey } from "@/lib/agent-tree/query";

type Params = Promise<{ id: string }>;

// Screen 10 (design/screens/10-agent-tree.html): the agent tree of task #id.
// The params are request data, so they are read inside the Suspense boundary.
export default function AgentTreePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<AgentTreeSkeleton />}>
      <PrefetchedAgentTree params={params} />
    </Suspense>
  );
}

async function PrefetchedAgentTree({ params }: { params: Params }) {
  // Per-request data (session, clock): render at request time.
  await io();
  const { id } = await params;
  const number = parseTaskNumber(id);
  if (number === null) notFound();
  const result = await loadAgentTreeForCurrentUser(id);
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "not_found") notFound();

  const queryClient = new QueryClient();
  queryClient.setQueryData(agentTreeQueryKey(number), result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AgentTreeView taskNumber={number} />
    </HydrationBoundary>
  );
}
