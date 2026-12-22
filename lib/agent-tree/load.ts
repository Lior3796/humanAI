import "server-only";
import { loadAgentTree, type AgentTreeData } from "@/db/agent-tree";
import { stopRunRow } from "@/lib/agents/runs";
import { AGENT_EVENTS, sendAgentEvents } from "@/lib/inngest/client";
import { asUser, currentUserId } from "@/lib/db/as-user";

export type AgentTreeResult =
  | { status: "ok"; data: AgentTreeData }
  | { status: "signed_out" }
  | { status: "not_found" };

/** "142" or "#142" → 142; anything else → null. */
export function parseTaskNumber(raw: string): number | null {
  const n = Number(decodeURIComponent(raw).replace(/^#/, ""));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** The agent tree of a task for the signed-in user, read under RLS. */
export async function loadAgentTreeForCurrentUser(
  rawNumber: string,
): Promise<AgentTreeResult> {
  const number = parseTaskNumber(rawNumber);
  if (number === null) return { status: "not_found" };
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) => loadAgentTree(tx, number));
  return data ? { status: "ok", data } : { status: "not_found" };
}

export type StopTreeResult =
  | { status: "ok"; stopped: number }
  | { status: "signed_out" | "not_found" | "nothing_live" };

/**
 * "עצירת כל העץ": stops every live run of the tree in one transaction, as the
 * signed-in user (RLS refuses viewers), then tells the engine. The DB state is
 * what counts: if the event cannot be sent, the engine still sees the runs as
 * stopped when it next checks.
 */
export async function stopTreeForCurrentUser(
  rawNumber: string,
): Promise<StopTreeResult> {
  const number = parseTaskNumber(rawNumber);
  if (number === null) return { status: "not_found" };
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };

  const stopped = await asUser(userId, async (tx) => {
    const tree = await loadAgentTree(tx, number);
    if (!tree) return null;
    const ids: string[] = [];
    for (const runId of tree.liveRunIds) {
      if (await stopRunRow(tx, runId)) ids.push(runId);
    }
    return ids;
  });
  if (stopped === null) return { status: "not_found" };
  if (stopped.length === 0) return { status: "nothing_live" };

  await sendAgentEvents(
    stopped.map((runId) => ({
      name: AGENT_EVENTS.runStopped,
      data: { runId },
    })),
  ).catch((error: unknown) => {
    console.error("stopTree: could not notify the engine", error);
  });
  return { status: "ok", stopped: stopped.length };
}
