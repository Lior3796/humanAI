import { BOARD_COLUMNS } from "@/db/board";
import type {
  DashboardActivity,
  DashboardApproval,
  DashboardTask,
} from "@/db/dashboard";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "לפני 4 דק׳", "לפני שעה", "לפני שעתיים", "אתמול"... like screen 03. */
export function formatAgo(atMs: number, nowMs: number): string {
  const diff = Math.max(0, nowMs - atMs);
  if (diff < MINUTE) return "עכשיו";
  if (diff < HOUR) {
    const minutes = Math.floor(diff / MINUTE);
    return minutes === 1 ? "לפני דקה" : `לפני ${minutes} דק׳`;
  }
  if (diff < DAY) {
    const hours = Math.floor(diff / HOUR);
    if (hours === 1) return "לפני שעה";
    if (hours === 2) return "לפני שעתיים";
    return `לפני ${hours} שעות`;
  }
  const days = Math.floor(diff / DAY);
  if (days === 1) return "אתמול";
  if (days === 2) return "לפני יומיים";
  return `לפני ${days} ימים`;
}

/** Whole days from `from` to `to`, both "YYYY-MM-DD". */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}

/** A due date as on screen 03: "היום", "מחר", or "24.12". */
export function formatDue(dueDate: string | null, today: string): string {
  if (!dueDate) return "";
  const days = daysBetween(today, dueDate);
  if (days === 0) return "היום";
  if (days === 1) return "מחר";
  const [, month, day] = dueDate.split("-");
  return `${day}.${month}`;
}

/** "$184" for whole-dollar amounts and large sums, "$3.85" otherwise. */
export function formatUsd(value: number): string {
  if (value >= 100 || Number.isInteger(value)) {
    return `$${Math.round(value).toLocaleString("en-US")}`;
  }
  return `$${value.toFixed(2)}`;
}

/** Share of the budget spent, 0 to 100. */
export function budgetPercent(spent: number, budget: number): number {
  if (budget <= 0) return spent > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, (spent / budget) * 100));
}

/** The chip on a "my tasks" row: "סוכן רץ" (lime) or the board column's label. */
export function taskChip(task: Pick<DashboardTask, "status" | "agentStatus">): {
  label: string;
  ai: boolean;
} {
  if (task.agentStatus === "running") return { label: "סוכן רץ", ai: true };
  const column = BOARD_COLUMNS.find((c) => c.status === task.status);
  return { label: column?.label ?? task.status, ai: false };
}

/** The second line of a pending approval, e.g. "מבקש לסגור את #147: כתיבת דף נחיתה". */
export function approvalLine(approval: DashboardApproval): string {
  switch (approval.kind) {
    case "complete_task":
      return `מבקש לסגור את #${approval.taskNumber}: ${approval.taskTitle}`;
    case "spawn_subagents":
      return `${approval.summary} ב-#${approval.taskNumber}`;
    default:
      return approval.summary;
  }
}

/**
 * What happened, after the actor's name: "שמר תוצר:", "ביקש אישור לסיום #147"...
 * People's verbs use the "/ה" form, since we do not know their gender.
 */
export function activityText(activity: DashboardActivity): {
  text: string;
  /** A file name shown in mono after the text. */
  file: string | null;
} {
  const task = `#${activity.taskNumber}`;
  const human = activity.actorKind === "human";
  switch (activity.kind) {
    case "artifact_saved":
      return {
        text: human ? "שמר/ה תוצר:" : "שמר תוצר:",
        file: activity.artifactName,
      };
    case "approval_requested":
      return {
        text:
          activity.approvalKind === "complete_task"
            ? `ביקש אישור לסיום ${task}`
            : `ביקש אישור ב-${task}`,
        file: null,
      };
    case "approval_decided":
      if (activity.decision === "rejected") {
        return { text: `דחה/תה בקשה ב-${task}`, file: null };
      }
      return {
        text:
          activity.approvalKind === "complete_task"
            ? `אישר/ה את ${task} וסגר/ה אותה`
            : `אישר/ה בקשה ב-${task}`,
        file: null,
      };
  }
}
