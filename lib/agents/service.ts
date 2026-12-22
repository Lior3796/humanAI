import "server-only";
import { asUser } from "@/lib/db/as-user";
import { decideApprovalTx, type DecideTxResult } from "./decide";
import { AGENT_EVENTS, sendAgentEvents } from "@/lib/inngest/client";
import {
  createRun,
  runOnAssigned,
  runOnStatusChanged,
  stopRunRow,
  type CreatedRun,
  type Decision,
  type RunTrigger,
} from "./runs";

/**
 * The agent engine's entry points for the app (screens 05, 07, 08, 09, 11).
 * Each one writes as the signed-in user under RLS, so a viewer or someone
 * outside the workspace is refused by the database, then sends the Inngest
 * event that does the work in the background.
 */

/**
 * Sends engine events after the rows are committed. A failed send is logged,
 * not thrown: the person's action is already saved (a stopped run stays
 * stopped, and the engine checks the run's status before each step), so the
 * screen must not report it as failed.
 */
async function notify(events: Parameters<typeof sendAgentEvents>[0]) {
  try {
    await sendAgentEvents(events);
  } catch (error) {
    console.error("agent engine: could not send events", error);
  }
}

async function enqueue(run: CreatedRun | null): Promise<CreatedRun | null> {
  if (run) {
    await notify([
      { name: AGENT_EVENTS.runRequested, data: { runId: run.runId } },
    ]);
  }
  return run;
}

/** Trigger "manual" (the "הרץ" button). Null: no such agent, or it is already running. */
export async function startAgentRun(
  userId: string,
  agentId: string,
  trigger: RunTrigger = "manual",
): Promise<CreatedRun | null> {
  return enqueue(
    await asUser(userId, (tx) => createRun(tx, { agentId, trigger, userId })),
  );
}

/** Call after an agent is assigned to a task (screen 08 "צור סוכן"). */
export async function afterTaskAssigned(
  userId: string,
  taskId: string,
): Promise<CreatedRun | null> {
  return enqueue(
    await asUser(userId, (tx) => runOnAssigned(tx, taskId, userId)),
  );
}

/** Call after a task's status changed (board drag, screen 05). */
export async function afterTaskStatusChanged(
  userId: string,
  taskId: string,
): Promise<CreatedRun | null> {
  return enqueue(
    await asUser(userId, (tx) => runOnStatusChanged(tx, taskId, userId)),
  );
}

/** "עצור ריצה" (screen 09). False when the run is not live. */
export async function stopRun(userId: string, runId: string): Promise<boolean> {
  const stopped = await asUser(userId, (tx) => stopRunRow(tx, runId));
  if (stopped) {
    await notify([{ name: AGENT_EVENTS.runStopped, data: { runId } }]);
  }
  return stopped;
}

export type DecideResult =
  | Exclude<DecideTxResult, { status: "ok" }>
  | Omit<Extract<DecideTxResult, { status: "ok" }>, "runStopped">;

/**
 * "אישור" / "דחייה" (screen 11). Saves the decision and applies it to the run
 * under RLS (see `decideApprovalTx`), then tells Inngest: an approval wakes the
 * run waiting on it, a rejection cancels the stopped run's function.
 *
 * The database is the source of truth, so a failed event send is logged and
 * the decision still stands (locally there may be no Inngest dev server).
 */
export async function decideApproval(
  userId: string,
  approvalId: string,
  decision: Decision,
  note?: string | null,
): Promise<DecideResult> {
  const result = await asUser(userId, (tx) =>
    decideApprovalTx(tx, { userId, approvalId, decision, note: note ?? null }),
  );
  if (result.status !== "ok") return result;

  const { runId, runStopped, ...rest } = result;
  if (runId) {
    const event =
      decision === "approved"
        ? {
            name: AGENT_EVENTS.approvalDecided,
            data: { approvalId, runId },
          }
        : runStopped
          ? { name: AGENT_EVENTS.runStopped, data: { runId } }
          : null;
    if (event) {
      await notify([event]);
    }
  }
  return { ...rest, runId };
}
