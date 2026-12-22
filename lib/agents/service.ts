import "server-only";
import { asUser } from "@/lib/db/as-user";
import { AGENT_EVENTS, sendAgentEvents } from "@/lib/inngest/client";
import {
  createRun,
  decideApprovalRow,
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

/** "אשר" / "דחה" (screen 11). False when the approval is not pending. */
export async function decideApproval(
  userId: string,
  approvalId: string,
  decision: Decision,
  note?: string | null,
): Promise<boolean> {
  const row = await asUser(userId, (tx) =>
    decideApprovalRow(tx, { approvalId, decision, note, userId }),
  );
  if (!row) return false;
  if (row.runId) {
    await notify([
      {
        name: AGENT_EVENTS.approvalDecided,
        data: { approvalId, runId: row.runId },
      },
    ]);
  }
  return true;
}
