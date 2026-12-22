/**
 * The Inngest function that drives an agent run (lib/inngest/agent-run.ts):
 * it pauses on approvals, resumes after a decision, stops when nobody
 * decides, and is cancelled by "agent/run.stopped".
 */
import { InngestTestEngine } from "@inngest/test";
import { describe, expect, it, vi } from "vitest";
import type { SegmentOutcome } from "@/lib/agents/engine";
import {
  agentRun,
  driveRun,
  type RunSteps,
  type RunWork,
} from "@/lib/inngest/agent-run";
import { AGENT_EVENTS } from "@/lib/inngest/client";

const RUN = "50000000-0000-4000-8000-0000000000aa";

/** A fake `step`: runs steps inline and answers waits from `events`. */
function fakeStep(events: Record<string, unknown>) {
  const ids: string[] = [];
  const waits: { id: string; opts: unknown }[] = [];
  const step: RunSteps = {
    run: async (id, fn) => {
      ids.push(id);
      return fn();
    },
    waitForEvent: async (id, opts) => {
      ids.push(id);
      waits.push({ id, opts });
      return events[id] ?? null;
    },
  };
  return { step, ids, waits };
}

function fakeWork(
  segments: SegmentOutcome[],
  over: Partial<RunWork> = {},
): RunWork {
  let i = 0;
  return {
    segment: vi.fn(async () => segments[i++]!),
    approvalStatus: vi.fn(async () => "pending"),
    applyDecision: vi.fn(async () => ({ resume: true as const })),
    expire: vi.fn(async () => {}),
    fail: vi.fn(async () => {}),
    ...over,
  };
}

describe("agent-run loop", () => {
  it("waits for the approval, applies it, and runs the next segment", async () => {
    const { step, ids, waits } = fakeStep({
      "wait-approval-0": { data: { approvalId: "a1", runId: RUN } },
    });
    const work = fakeWork([
      { kind: "awaiting_approval", approvalId: "a1" },
      { kind: "stopped", reason: "budget_exhausted" },
    ]);
    const result = await driveRun(RUN, step, work);

    expect(result).toEqual({ kind: "stopped", reason: "budget_exhausted" });
    expect(ids).toEqual([
      "segment-0",
      "check-approval-0",
      "wait-approval-0",
      "apply-decision-0",
      "segment-1",
    ]);
    expect(waits[0]!.opts).toEqual({
      event: AGENT_EVENTS.approvalDecided,
      timeout: "7d",
      if: 'async.data.approvalId == "a1"',
    });
    expect(work.applyDecision).toHaveBeenCalledWith("a1");
  });

  it("skips the wait when the decision came first", async () => {
    const { step, ids } = fakeStep({});
    const work = fakeWork([{ kind: "awaiting_approval", approvalId: "a1" }], {
      approvalStatus: vi.fn(async () => "approved"),
      applyDecision: vi.fn(async () => ({
        resume: false as const,
        outcome: { kind: "finished" as const },
      })),
    });
    expect(await driveRun(RUN, step, work)).toEqual({ kind: "finished" });
    expect(ids).not.toContain("wait-approval-0");
  });

  it("stops the run when nobody decides in time", async () => {
    const { step } = fakeStep({});
    const work = fakeWork([{ kind: "awaiting_approval", approvalId: "a1" }]);
    expect(await driveRun(RUN, step, work)).toEqual({
      kind: "stopped",
      reason: "stopped",
    });
    expect(work.expire).toHaveBeenCalledWith(RUN);
  });
});

describe("agent-run Inngest function", () => {
  it("runs the loop from the run.requested event", async () => {
    const t = new InngestTestEngine({ function: agentRun });
    const { result } = await t.execute({
      events: [{ name: AGENT_EVENTS.runRequested, data: { runId: RUN } }],
      steps: [{ id: "segment-0", handler: () => ({ kind: "finished" }) }],
    });
    expect(result).toEqual({ kind: "finished" });
  });

  it("has retries and is cancelled by a stop event", () => {
    const config = agentRun["opts"] as unknown as {
      retries: number;
      cancelOn: { event: string; match: string }[];
      triggers: { event: string }[];
    };
    expect(config.retries).toBe(3);
    expect(config.triggers).toEqual([{ event: AGENT_EVENTS.runRequested }]);
    expect(config.cancelOn).toEqual([
      { event: AGENT_EVENTS.runStopped, match: "data.runId" },
    ]);
  });
});
