import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RunSkeleton, RunView } from "@/components/runs/run-view";
import { loadRunViewForCurrentUser } from "@/lib/runs/load";
import { runQueryKey } from "@/lib/runs/query";

// Screen 09 (design/screens/09-agent-run.html). The data is read on the server
// and handed to TanStack Query; Supabase Realtime refetches it as the run goes.
export default function RunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<RunSkeleton />}>
      <PrefetchedRun params={params} />
    </Suspense>
  );
}

async function PrefetchedRun({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const result = await loadRunViewForCurrentUser(id);
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "not_found") notFound();

  const queryClient = new QueryClient();
  queryClient.setQueryData(runQueryKey(id), result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <RunView runId={id} />
    </HydrationBoundary>
  );
}
