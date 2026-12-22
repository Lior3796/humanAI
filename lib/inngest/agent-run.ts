import { z } from "zod";
import {
  applyApprovalDecision,
  executeSegment,
  expireRun,
  markRunFailed,
  type DecisionOutcome,
  type EngineDeps,
  type SegmentOutcome,
} from "@/lib/agents/engine";
import { serviceSql } from "@/lib/agents/sql";
import { AGENT_EVENTS, inngest, sendAgentEvents } from "./client";

/** How many approval pauses one run may go through. */
const MAX_SEGMENTS = 20;
/** How long a run waits for a person's decision before it stops. */
export const APPROVAL_TIMEOUT = "7d";

const runData = z.object({ runId: z.string().uuid() });

function deps(): EngineDeps {
  return {
    sql: serviceSql(),
    enqueue: (runIds) =>
      sendAgentEvents(
        runIds.map((runId) => ({
          name: AGENT_EVENTS.runRequested,
          data: { runId },
        })),
      ),
  };
}

/** The work the run loop does; tests replace it. */
export type RunWork = {
  segment: (runId: string) => Promise<SegmentOutcome>;
  approvalStatus: (approvalId: string) => Promise<string>;
  applyDecision: (approvalId: string) => Promise<DecisionOutcome>;
  expire: (runId: string) => Promise<void>;
  fail: (runId: string, error: string) => Promise<void>;
};

export const realWork: RunWork = {
  segment: (runId) => executeSegment(deps(), runId),
  approvalStatus: async (approvalId) => {
    const [row] = await serviceSql()<{ status: string }[]>`
      select status from public.approvals where id = ${approvalId}
    `;
    return row?.status ?? "missing";
  },
  applyDecision: (approvalId) =>
    applyApprovalDecision(serviceSql(), approvalId),
  expire: (runId) => expireRun(serviceSql(), runId),
  fail: (runId, error) => markRunFailed(serviceSql(), runId, error),
};

/** The parts of the Inngest `step` object the run loop uses. */
export type RunSteps = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  waitForEvent(
    id: string,
    opts: { event: string; timeout: string; if: string },
  ): Promise<unknown>;
};

/**
 * The run loop. Each segment is a durable, retried step; between segments it
 * sleeps until the approval it paused on is decided.
 */
export async function driveRun(
  runId: string,
  step: RunSteps,
  work: RunWork = realWork,
): Promise<SegmentOutcome> {
  for (let i = 0; i < MAX_SEGMENTS; i++) {
    const outcome = await step.run(`segment-${i}`, () => work.segment(runId));
    if (outcome.kind !== "awaiting_approval") return outcome;
    const { approvalId } = outcome;

    // The decision may have come in before we started waiting.
    const status = await step.run(`check-approval-${i}`, () =>
      work.approvalStatus(approvalId),
    );
    if (status === "pending") {
      const decided = await step.waitForEvent(`wait-approval-${i}`, {
        event: AGENT_EVENTS.approvalDecided,
        timeout: APPROVAL_TIMEOUT,
        if: `async.data.approvalId == "${approvalId}"`,
      });
      if (!decided) {
        await step.run(`expire-${i}`, () => work.expire(runId));
        return { kind: "stopped", reason: "stopped" };
      }
    }

    const next = await step.run(`apply-decision-${i}`, () =>
      work.applyDecision(approvalId),
    );
    if (!next.resume) return next.outcome;
  }
  await step.run("too-many-pauses", () =>
    work.fail(runId, "too_many_approval_pauses"),
  );
  return { kind: "stopped", reason: "max_steps" };
}

/**
 * One Inngest function invocation per AgentRun, with retries. "עצור ריצה"
 * cancels it (cancelOn); after the last retry the run is marked failed.
 */
export const agentRun = inngest.createFunction(
  {
    id: "agent-run",
    name: "Agent run",
    triggers: [{ event: AGENT_EVENTS.runRequested }],
    retries: 3,
    // One live execution per run, even if the event is sent twice.
    concurrency: { key: "event.data.runId", limit: 1 },
    cancelOn: [{ event: AGENT_EVENTS.runStopped, match: "data.runId" }],
    onFailure: async ({ event, error }) => {
      const { runId } = runData.parse(event.data.event.data);
      await markRunFailed(serviceSql(), runId, error.message);
    },
  },
  async ({ event, step }) =>
    driveRun(runData.parse(event.data).runId, step as unknown as RunSteps),
);

export const agentFunctions = [agentRun];
