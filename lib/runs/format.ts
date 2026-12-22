import type { AgentRun } from "@/db/schema";

/** Run times show in the team's time zone, the same on server and client. */
export const RUN_TIME_ZONE = "Asia/Jerusalem";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: RUN_TIME_ZONE,
});

/** "09:14:02". */
export function formatStepTime(atMs: number): string {
  return timeFormat.format(atMs);
}

/** "$0.84". */
export function formatRunUsd(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

/** "48,210". */
export function formatTokens(n: number): string {
  return n.toLocaleString("en-US");
}

/** Spent share of the budget, 0 to 100. */
export function budgetShare(costUsd: number, budgetUsd: number): number {
  if (budgetUsd <= 0) return 0;
  return Math.min(100, Math.max(0, (costUsd / budgetUsd) * 100));
}

export const LIVE_RUN: AgentRun["status"][] = [
  "queued",
  "running",
  "awaiting_approval",
];

export function isLive(status: AgentRun["status"]): boolean {
  return LIVE_RUN.includes(status);
}

/** The status chip of a run (sub-agents list, header). `ai`: lime fill. */
export function runChip(status: AgentRun["status"]): {
  label: string;
  ai: boolean;
} {
  switch (status) {
    case "queued":
      return { label: "בתור", ai: false };
    case "running":
      return { label: "רץ", ai: true };
    case "awaiting_approval":
      return { label: "ממתין לאישור", ai: false };
    case "succeeded":
      return { label: "הושלם", ai: false };
    case "failed":
      return { label: "נכשל", ai: false };
    case "stopped":
      return { label: "נעצר", ai: false };
  }
}

/** "14 צעדים · מתעדכן בזמן אמת" and its end-of-run variants. */
export function logCaption(
  steps: number,
  status: AgentRun["status"],
  error: string | null,
): string {
  const count = steps === 1 ? "צעד אחד" : `${steps} צעדים`;
  if (isLive(status)) {
    return status === "awaiting_approval"
      ? `${count} · ממתין לאישור`
      : `${count} · מתעדכן בזמן אמת`;
  }
  if (status === "stopped") {
    return error === "budget_exhausted"
      ? `${count} · נעצר: התקציב נגמר`
      : `${count} · נעצר`;
  }
  if (status === "failed") return `${count} · נכשל`;
  return `${count} · הסתיים`;
}
