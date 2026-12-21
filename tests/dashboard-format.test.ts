import { describe, expect, it } from "vitest";
import type { DashboardActivity, DashboardApproval } from "@/db/dashboard";
import {
  activityText,
  approvalLine,
  budgetPercent,
  formatAgo,
  formatDue,
  formatUsd,
  taskChip,
} from "@/lib/dashboard/format";

const now = Date.parse("2026-12-21T12:00:00Z");
const ago = (ms: number) => formatAgo(now - ms, now);
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("formatAgo", () => {
  it("uses the screen 03 wording", () => {
    expect(ago(10_000)).toBe("עכשיו");
    expect(ago(MIN)).toBe("לפני דקה");
    expect(ago(4 * MIN)).toBe("לפני 4 דק׳");
    expect(ago(20 * MIN)).toBe("לפני 20 דק׳");
    expect(ago(HOUR)).toBe("לפני שעה");
    expect(ago(2 * HOUR)).toBe("לפני שעתיים");
    expect(ago(3 * HOUR)).toBe("לפני 3 שעות");
    expect(ago(25 * HOUR)).toBe("אתמול");
    expect(ago(49 * HOUR)).toBe("לפני יומיים");
    expect(ago(5 * 24 * HOUR)).toBe("לפני 5 ימים");
  });

  it("treats times in the future as now", () => {
    expect(formatAgo(now + HOUR, now)).toBe("עכשיו");
  });
});

describe("formatDue", () => {
  it("says today and tomorrow, else day.month", () => {
    expect(formatDue("2026-12-21", "2026-12-21")).toBe("היום");
    expect(formatDue("2026-12-22", "2026-12-21")).toBe("מחר");
    expect(formatDue("2026-12-24", "2026-12-21")).toBe("24.12");
    expect(formatDue("2027-01-02", "2026-12-31")).toBe("02.01");
    expect(formatDue(null, "2026-12-21")).toBe("");
  });
});

describe("formatUsd and budgetPercent", () => {
  it("formats like $184 and $1.92", () => {
    expect(formatUsd(184.4)).toBe("$184");
    expect(formatUsd(500)).toBe("$500");
    expect(formatUsd(1200)).toBe("$1,200");
    expect(formatUsd(3.85)).toBe("$3.85");
    expect(formatUsd(0)).toBe("$0");
  });

  it("clamps the bar to 0..100", () => {
    expect(budgetPercent(184, 500)).toBeCloseTo(36.8);
    expect(budgetPercent(900, 500)).toBe(100);
    expect(budgetPercent(0, 0)).toBe(0);
  });
});

describe("taskChip", () => {
  it("shows a lime chip while the task's agent runs", () => {
    expect(taskChip({ status: "in_progress", agentStatus: "running" })).toEqual(
      { label: "סוכן רץ", ai: true },
    );
  });

  it("otherwise shows the board column", () => {
    expect(taskChip({ status: "in_progress", agentStatus: null }).label).toBe(
      "בעבודה",
    );
    expect(taskChip({ status: "todo", agentStatus: "idle" }).label).toBe(
      "לביצוע",
    );
    expect(
      taskChip({
        status: "awaiting_approval",
        agentStatus: "awaiting_approval",
      }),
    ).toEqual({ label: "ממתין לאישור", ai: false });
  });
});

const approval: DashboardApproval = {
  id: "a",
  kind: "complete_task",
  summary: "מבקש לסמן את המשימה כהושלמה",
  agentName: "סוכן תוכן",
  taskNumber: 147,
  taskTitle: "כתיבת דף נחיתה",
  costUsd: "1.92",
  createdAtMs: now,
};

describe("approvalLine", () => {
  it("names the task for each kind", () => {
    expect(approvalLine(approval)).toBe("מבקש לסגור את #147: כתיבת דף נחיתה");
    expect(
      approvalLine({
        ...approval,
        kind: "spawn_subagents",
        summary: "מבקש ליצור 3 סוכני משנה",
        taskNumber: 142,
      }),
    ).toBe("מבקש ליצור 3 סוכני משנה ב-#142");
    expect(
      approvalLine({
        ...approval,
        kind: "external_action",
        summary: "מבקש לפתוח PR ב-GitHub",
      }),
    ).toBe("מבקש לפתוח PR ב-GitHub");
  });
});

const activity: DashboardActivity = {
  id: "x",
  kind: "artifact_saved",
  atMs: now,
  actorKind: "agent",
  actorName: "סוכן מחקר",
  taskNumber: 142,
  artifactName: "competitors.md",
  approvalKind: null,
  decision: null,
};

describe("activityText", () => {
  it("describes saved files, requests and decisions", () => {
    expect(activityText(activity)).toEqual({
      text: "שמר תוצר:",
      file: "competitors.md",
    });
    expect(
      activityText({
        ...activity,
        kind: "approval_requested",
        approvalKind: "complete_task",
        taskNumber: 147,
        artifactName: null,
      }).text,
    ).toBe("ביקש אישור לסיום #147");
    expect(
      activityText({
        ...activity,
        kind: "approval_decided",
        actorKind: "human",
        approvalKind: "complete_task",
        decision: "approved",
        taskNumber: 139,
      }).text,
    ).toBe("אישר/ה את #139 וסגר/ה אותה");
    expect(
      activityText({
        ...activity,
        kind: "approval_decided",
        actorKind: "human",
        approvalKind: "external_action",
        decision: "rejected",
      }).text,
    ).toBe("דחה/תה בקשה ב-#142");
  });
});
