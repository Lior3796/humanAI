import { queryOptions } from "@tanstack/react-query";
import type { BoardData } from "@/db/board";
import type { Move, TaskStatus } from "./move";

export const boardQueryKey = (projectId: string) =>
  ["board", projectId] as const;

/** Shared by the server prefetch and the client view. */
export const boardQuery = (projectId: string) =>
  queryOptions({
    queryKey: boardQueryKey(projectId),
    queryFn: async (): Promise<BoardData> => {
      const res = await fetch(`/api/projects/${projectId}/board`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Board request failed: ${res.status}`);
      return (await res.json()) as BoardData;
    },
    staleTime: 30_000,
  });

async function send(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as {
    error?: string;
    number?: number;
  };
  if (!res.ok) throw new Error(json.error ?? "unknown");
  return json;
}

export const postMove = (move: Move) =>
  send(`/api/tasks/${move.taskId}/move`, {
    status: move.status,
    orderedIds: move.orderedIds,
  });

export const postTask = (
  projectId: string,
  title: string,
  status: TaskStatus,
) => send(`/api/projects/${projectId}/tasks`, { title, status });
