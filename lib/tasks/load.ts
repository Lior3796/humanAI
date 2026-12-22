import "server-only";
import {
  addComment,
  loadTaskDetail,
  stopTaskAgents,
  updateTask,
  type MutationResult,
  type TaskDetail,
  type TaskPatch,
} from "@/db/task-detail";
import { asUser, currentUserId } from "@/lib/db/as-user";

export type TaskResult =
  | { status: "ok"; data: TaskDetail }
  | { status: "signed_out" }
  | { status: "not_found" };

/** One task (screen 07) for the signed-in user, read under RLS. */
export async function loadTaskForCurrentUser(
  number: number,
): Promise<TaskResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) => loadTaskDetail(tx, userId, number));
  return data ? { status: "ok", data } : { status: "not_found" };
}

type Result = MutationResult | { status: "signed_out" };

async function asCurrentUser(
  fn: (
    tx: Parameters<Parameters<typeof asUser>[1]>[0],
    userId: string,
  ) => Promise<MutationResult>,
): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  return asUser(userId, (tx) => fn(tx, userId));
}

export function updateTaskForCurrentUser(number: number, patch: TaskPatch) {
  return asCurrentUser((tx, userId) => updateTask(tx, userId, number, patch));
}

export function addCommentForCurrentUser(number: number, body: string) {
  return asCurrentUser((tx, userId) => addComment(tx, userId, number, body));
}

export function stopAgentsForCurrentUser(number: number) {
  return asCurrentUser((tx, userId) => stopTaskAgents(tx, userId, number));
}

/** HTTP status for a mutation result. */
export const RESULT_STATUS = {
  ok: 200,
  invalid: 400,
  signed_out: 401,
  forbidden: 403,
  not_found: 404,
} as const;
