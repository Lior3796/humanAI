import "server-only";
import { loadRunView, type RunViewData } from "@/db/run-view";
import { asUser, currentUserId } from "@/lib/db/as-user";

export type RunViewResult =
  | { status: "ok"; data: RunViewData }
  | { status: "signed_out" }
  | { status: "not_found" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The run page's data for the signed-in user, read under RLS. */
export async function loadRunViewForCurrentUser(
  runId: string,
): Promise<RunViewResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  if (!UUID.test(runId)) return { status: "not_found" };
  const data = await asUser(userId, (tx) => loadRunView(tx, userId, runId));
  return data ? { status: "ok", data } : { status: "not_found" };
}
