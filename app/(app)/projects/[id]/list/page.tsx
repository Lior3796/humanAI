import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  TaskListSkeleton,
  TaskListView,
} from "@/components/task-list/task-list-view";
import { loadTaskListForCurrentUser } from "@/lib/task-list/load";
import { taskListQueryKey } from "@/lib/task-list/query";

// Screen 06 (design/screens/06-board-list.html). The data is read on the server
// and handed to TanStack Query, which refetches it from /api/projects/[id]/tasks.
export default function ListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<TaskListSkeleton />}>
      <PrefetchedList params={params} />
    </Suspense>
  );
}

async function PrefetchedList({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const result = await loadTaskListForCurrentUser(id);
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "not_found") notFound();

  const queryClient = new QueryClient();
  queryClient.setQueryData(taskListQueryKey(id), result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <TaskListView projectId={id} />
    </HydrationBoundary>
  );
}
