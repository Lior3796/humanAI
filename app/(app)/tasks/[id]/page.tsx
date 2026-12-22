import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  TaskDetailSkeleton,
  TaskDetailView,
} from "@/components/tasks/task-detail-view";
import { parseTaskNumber } from "@/lib/tasks/format";
import { loadTaskForCurrentUser } from "@/lib/tasks/load";
import { taskQueryKey } from "@/lib/tasks/query";

// Screen 07 (design/screens/07-task-detail.html). `id` is the task number
// shown on cards, e.g. /tasks/142. The data is read on the server and handed
// to TanStack Query, which refetches it from /api/tasks/[id].
export default function TaskPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<TaskDetailSkeleton />}>
      <PrefetchedTask params={params} />
    </Suspense>
  );
}

async function PrefetchedTask({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const number = parseTaskNumber((await params).id);
  if (number === null) notFound();
  const result = await loadTaskForCurrentUser(number);
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "not_found") notFound();

  const queryClient = new QueryClient();
  queryClient.setQueryData(taskQueryKey(number), result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <TaskDetailView number={number} />
    </HydrationBoundary>
  );
}
