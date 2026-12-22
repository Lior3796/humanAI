import "server-only";
import {
  BOARD_COLUMNS,
  createTask,
  loadBoardPage,
  moveTask,
  type BoardData,
} from "@/db/board";
import { asUser, currentUserId } from "@/lib/db/as-user";
import type { TaskStatus } from "./move";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export const isTaskStatus = (value: unknown): value is TaskStatus =>
  BOARD_COLUMNS.some((c) => c.status === value);

/** Postgres refuses a write under row level security (a viewer). */
const RLS_VIOLATION = "42501";

export type BoardResult =
  { status: "ok"; data: BoardData } | { status: "signed_out" | "not_found" };

/** The board of one project for the signed-in user, read under RLS. */
export async function loadBoardForCurrentUser(
  projectId: string,
): Promise<BoardResult> {
  if (!isUuid(projectId)) return { status: "not_found" };
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) =>
    loadBoardPage(tx, userId, projectId),
  );
  return data ? { status: "ok", data } : { status: "not_found" };
}

/** The first project of the user's first workspace, or null. */
export async function firstProjectIdForCurrentUser(): Promise<
  string | null | "signed_out"
> {
  const userId = await currentUserId();
  if (!userId) return "signed_out";
  return asUser(userId, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      select p.id
      from public.members m
      join public.projects p on p.workspace_id = m.workspace_id
      where m.user_id = ${userId}
      order by m.created_at, m.id, p.created_at, p.id
      limit 1
    `;
    return row?.id ?? null;
  });
}

export type WriteResult =
  | { status: "ok"; id?: string; number?: number }
  | { status: "invalid" | "signed_out" | "not_found" | "forbidden" };

/** Moves a card for the signed-in user (body of POST /api/tasks/[id]/move). */
export async function moveTaskForCurrentUser(
  taskId: string,
  body: unknown,
): Promise<WriteResult> {
  const { status, orderedIds } = (body ?? {}) as {
    status?: unknown;
    orderedIds?: unknown;
  };
  if (
    !isUuid(taskId) ||
    !isTaskStatus(status) ||
    !Array.isArray(orderedIds) ||
    orderedIds.length > 1000 ||
    !orderedIds.every(isUuid)
  ) {
    return { status: "invalid" };
  }
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  return asUser(userId, (tx) => moveTask(tx, taskId, status, orderedIds));
}

export const TASK_TITLE_MAX = 200;

/** Adds a card to a column for the signed-in user. */
export async function createTaskForCurrentUser(
  projectId: string,
  body: unknown,
): Promise<WriteResult> {
  const { title: raw, status } = (body ?? {}) as {
    title?: unknown;
    status?: unknown;
  };
  const title = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (
    !isUuid(projectId) ||
    !isTaskStatus(status) ||
    title.length === 0 ||
    title.length > TASK_TITLE_MAX
  ) {
    return { status: "invalid" };
  }
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  try {
    const row = await asUser(userId, (tx) =>
      createTask(tx, userId, projectId, title, status),
    );
    return row ? { status: "ok", ...row } : { status: "not_found" };
  } catch (error) {
    if ((error as { code?: string }).code === RLS_VIOLATION) {
      return { status: "forbidden" };
    }
    throw error;
  }
}
