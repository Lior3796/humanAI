import { describe, expect, it } from "vitest";
import type { TaskAgent } from "@/db/task-detail";
import {
  agentLine,
  agentStats,
  canStop,
  parseCommentBody,
  parseTaskNumber,
  parseTaskPatch,
  priorityLabel,
  spentPercent,
  statusLabel,
} from "@/lib/tasks/format";

const agent: TaskAgent = {
  id: "a",
  name: "סוכן מחקר",
  model: "Claude",
  budgetUsd: 3,
  approvalPolicy: "before_finish",
  status: "running",
  subAgents: 3,
  steps: 14,
  costUsd: 0.84,
  runId: "r",
};

describe("agent card text", () => {
  it("matches the design's copy", () => {
    expect(agentLine(agent)).toBe(
      "Claude דרך OpenRouter · תקציב $3.00 · אישור לפני סיום",
    );
    expect(agentStats(agent)).toBe("3 סוכני משנה · 14 צעדים");
    expect(spentPercent(agent)).toBeCloseTo(28);
  });

  it("handles one and zero", () => {
    expect(agentStats({ ...agent, subAgents: 1, steps: 1 })).toBe(
      "סוכן משנה אחד · צעד אחד",
    );
    expect(spentPercent({ ...agent, budgetUsd: 0, costUsd: 0 })).toBe(0);
    expect(spentPercent({ ...agent, costUsd: 9 })).toBe(100);
  });

  it("stops only agents that still work", () => {
    expect(canStop("running")).toBe(true);
    expect(canStop("idle")).toBe(true);
    expect(canStop("done")).toBe(false);
    expect(canStop("stopped")).toBe(false);
  });
});

describe("labels", () => {
  it("names statuses and priorities in Hebrew", () => {
    expect(statusLabel("in_progress")).toBe("בעבודה");
    expect(priorityLabel("high")).toBe("גבוהה");
  });
});

describe("parseTaskPatch", () => {
  it("accepts and cleans valid fields", () => {
    expect(
      parseTaskPatch({
        title: "  כותרת   חדשה ",
        description: "  ",
        status: "done",
        priority: "low",
        dueDate: "2027-01-15",
        assignee: { kind: "agent", id: "40000000-0000-4000-8000-000000000142" },
      }),
    ).toEqual({
      title: "כותרת חדשה",
      description: null,
      status: "done",
      priority: "low",
      dueDate: "2027-01-15",
      assignee: { kind: "agent", id: "40000000-0000-4000-8000-000000000142" },
    });
    expect(parseTaskPatch({ dueDate: "", assignee: null })).toEqual({
      dueDate: null,
      assignee: null,
    });
  });

  it("refuses anything invalid or empty", () => {
    expect(parseTaskPatch({})).toBeNull();
    expect(parseTaskPatch(null)).toBeNull();
    expect(parseTaskPatch({ title: "" })).toBeNull();
    expect(parseTaskPatch({ status: "archived" })).toBeNull();
    expect(parseTaskPatch({ priority: 1 })).toBeNull();
    expect(parseTaskPatch({ dueDate: "15/01/2027" })).toBeNull();
    expect(parseTaskPatch({ assignee: { kind: "human", id: "x" } })).toBeNull();
  });
});

describe("parseCommentBody / parseTaskNumber", () => {
  it("trims comments and refuses empty ones", () => {
    expect(parseCommentBody({ body: "  שלום " })).toBe("שלום");
    expect(parseCommentBody({ body: "   " })).toBeNull();
    expect(parseCommentBody({ body: 5 })).toBeNull();
  });

  it("reads task numbers from the URL", () => {
    expect(parseTaskNumber("142")).toBe(142);
    expect(parseTaskNumber("0")).toBeNull();
    expect(parseTaskNumber("abc")).toBeNull();
    expect(parseTaskNumber("1e3")).toBeNull();
  });
});
