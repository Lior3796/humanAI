import { describe, expect, it } from "vitest";
import type { ApprovalItemData } from "@/db/approvals";
import {
  approvalTaskLine,
  approvalTitle,
  decisionLine,
  normalizeNote,
  NOTE_MAX,
  parseDecision,
} from "@/lib/approvals/format";

const item: ApprovalItemData = {
  id: "a",
  kind: "complete_task",
  status: "pending",
  summary: "מבקש לסמן את המשימה כהושלמה",
  details: "landing-page.md · 1,240 מילים",
  agentName: "סוכן תוכן",
  taskNumber: 147,
  taskTitle: "כתיבת דף נחיתה",
  costUsd: "1.92",
  createdAtMs: 0,
  decidedAtMs: null,
  decidedByName: null,
  note: null,
};

describe("approval lines", () => {
  it("match the design's copy", () => {
    expect(approvalTitle(item)).toBe("סוכן תוכן: מבקש לסמן את המשימה כהושלמה");
    expect(approvalTaskLine(item)).toBe("#147 · כתיבת דף נחיתה");
  });

  it("say who decided", () => {
    expect(decisionLine(item)).toBeNull();
    expect(
      decisionLine({ ...item, status: "approved", decidedByName: "דנה" }),
    ).toBe("אושר ע״י דנה");
    expect(decisionLine({ ...item, status: "rejected" })).toBe("נדחה");
  });
});

describe("request parsing", () => {
  it("accepts only approved or rejected", () => {
    expect(parseDecision("approved")).toBe("approved");
    expect(parseDecision("rejected")).toBe("rejected");
    expect(parseDecision("pending")).toBeNull();
    expect(parseDecision(undefined)).toBeNull();
  });

  it("trims notes and drops empty ones", () => {
    expect(normalizeNote("  תקצר  ")).toBe("תקצר");
    expect(normalizeNote("   ")).toBeNull();
    expect(normalizeNote(3)).toBeNull();
    expect(normalizeNote("א".repeat(NOTE_MAX + 5))).toHaveLength(NOTE_MAX);
  });
});
