import "server-only";
import { loadTaskList, type TaskListData } from "@/db/task-list";
import { asUser, currentUserId } from "@/lib/db/as-user";

export type TaskListResult =
  | { status: "ok"; data: TaskListData }
  | { status: "signed_out" }
  | { status: "not_found" };

/** A project's list view for the signed-in user, read under RLS. */
export async function loadTaskListForCurrentUser(
  projectId: string,
): Promise<TaskListResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) =>
    loadTaskList(tx, userId, projectId),
  );
  return data ? { status: "ok", data } : { status: "not_found" };
}
