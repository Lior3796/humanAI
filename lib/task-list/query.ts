import { queryOptions } from "@tanstack/react-query";
import type { TaskListData } from "@/db/task-list";

export const taskListQueryKey = (projectId: string) =>
  ["task-list", projectId] as const;

async function fetchTaskList(projectId: string): Promise<TaskListData> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/tasks`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error(`Task list request failed: ${res.status}`);
  return (await res.json()) as TaskListData;
}

/** Shared by the server prefetch and the client view. */
export const taskListQuery = (projectId: string) =>
  queryOptions({
    queryKey: taskListQueryKey(projectId),
    queryFn: () => fetchTaskList(projectId),
    staleTime: 30_000,
  });
