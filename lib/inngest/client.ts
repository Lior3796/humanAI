import { Inngest } from "inngest";

/**
 * The Inngest client. Locally, run the dev server (`pnpm dlx inngest-cli dev`)
 * and set INNGEST_DEV=1; in production set INNGEST_EVENT_KEY and
 * INNGEST_SIGNING_KEY.
 */
export const inngest = new Inngest({ id: "humanai" });

/** Event names of the agent engine (issue #13). */
export const AGENT_EVENTS = {
  /** data: { runId } — run a queued run. */
  runRequested: "agent/run.requested",
  /** data: { runId } — a person stopped the run; cancels its function. */
  runStopped: "agent/run.stopped",
  /** data: { approvalId, runId } — a person decided on an approval. */
  approvalDecided: "agent/approval.decided",
} as const;

export type AgentEvent =
  | { name: typeof AGENT_EVENTS.runRequested; data: { runId: string } }
  | { name: typeof AGENT_EVENTS.runStopped; data: { runId: string } }
  | {
      name: typeof AGENT_EVENTS.approvalDecided;
      data: { approvalId: string; runId: string };
    };

/** Sends engine events. The id makes a repeated send of the same event a no-op. */
export async function sendAgentEvents(events: AgentEvent[]): Promise<void> {
  if (events.length === 0) return;
  await inngest.send(
    events.map((e) => ({
      ...e,
      id:
        e.name === AGENT_EVENTS.approvalDecided
          ? `${e.name}:${e.data.approvalId}`
          : `${e.name}:${e.data.runId}`,
    })),
  );
}
