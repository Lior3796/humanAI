import type { ApprovalItemData, Decision } from "@/db/approvals";

/** The longest note we keep. */
export const NOTE_MAX = 1000;

export function parseDecision(value: unknown): Decision | null {
  return value === "approved" || value === "rejected" ? value : null;
}

/** Trimmed note, or null when empty; cut to NOTE_MAX. */
export function normalizeNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const note = value.trim().slice(0, NOTE_MAX);
  return note.length > 0 ? note : null;
}

/** "סוכן תוכן: מבקש לסמן את המשימה כהושלמה", the item's title line. */
export function approvalTitle(a: ApprovalItemData): string {
  return `${a.agentName}: ${a.summary}`;
}

/** "#147 · כתיבת דף נחיתה" */
export function approvalTaskLine(a: ApprovalItemData): string {
  return `#${a.taskNumber} · ${a.taskTitle}`;
}

/** "אושר ע״י דנה" / "נדחה ע״י דנה", for decided items. */
export function decisionLine(a: ApprovalItemData): string | null {
  if (a.status === "pending") return null;
  const verb = a.status === "approved" ? "אושר" : "נדחה";
  return a.decidedByName ? `${verb} ע״י ${a.decidedByName}` : verb;
}

export type ApprovalTab = "pending" | "approved" | "rejected";

export const APPROVAL_TABS: { id: ApprovalTab; label: string }[] = [
  { id: "pending", label: "ממתינים" },
  { id: "approved", label: "אושרו היום" },
  { id: "rejected", label: "נדחו" },
];
