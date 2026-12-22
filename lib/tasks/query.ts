import { queryOptions } from "@tanstack/react-query";
import type { TaskDetail, TaskPatch } from "@/db/task-detail";

export const taskQueryKey = (number: number) => ["task", number] as const;

async function fetchTask(number: number): Promise<TaskDetail> {
  const res = await fetch(`/api/tasks/${number}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Task request failed: ${res.status}`);
  return (await res.json()) as TaskDetail;
}

/** Shared by the server prefetch and the client view. */
export const taskQuery = (number: number) =>
  queryOptions({
    queryKey: taskQueryKey(number),
    queryFn: () => fetchTask(number),
    staleTime: 30_000,
  });

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error ?? "unknown");
  }
}

export const patchTask = (number: number, patch: TaskPatch) =>
  send(`/api/tasks/${number}`, "PATCH", patch);

export const postComment = (number: number, body: string) =>
  send(`/api/tasks/${number}/comments`, "POST", { body });

export const stopAgents = (number: number) =>
  send(`/api/tasks/${number}/agent/stop`, "POST");
