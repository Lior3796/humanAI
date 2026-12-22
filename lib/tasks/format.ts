import { BOARD_COLUMNS } from "@/db/board";
import type { Agent, Task } from "@/db/schema";
import type { TaskAgent, TaskPatch } from "@/db/task-detail";

export const TASK_STATUSES = BOARD_COLUMNS;

/** Screen 06: נמוכה, בינונית, גבוהה. */
export const TASK_PRIORITIES: { priority: Task["priority"]; label: string }[] =
  [
    { priority: "low", label: "נמוכה" },
    { priority: "medium", label: "בינונית" },
    { priority: "high", label: "גבוהה" },
  ];

export function statusLabel(status: Task["status"]): string {
  return BOARD_COLUMNS.find((c) => c.status === status)?.label ?? status;
}

export function priorityLabel(priority: Task["priority"]): string {
  return TASK_PRIORITIES.find((p) => p.priority === priority)?.label ?? "";
}

/** Screen 08's approval policies, as the agent card on screen 07 names them. */
const POLICY_LABELS: Record<Agent["approvalPolicy"], string> = {
  autonomous: "אוטונומי",
  before_finish: "אישור לפני סיום",
  sensitive_actions: "אישור לפעולות רגישות",
};

const AGENT_STATUS_LABELS: Record<Agent["status"], string> = {
  idle: "מחכה להתחלה",
  running: "רץ",
  awaiting_approval: "ממתין לאישור",
  done: "הושלם",
  stopped: "נעצר",
  failed: "נכשל",
};

export function agentStatusLabel(status: Agent["status"]): string {
  return AGENT_STATUS_LABELS[status];
}

/** "$0.84" */
export function usd(value: number): string {
  return `$${value.toFixed(2)}`;
}

/** "Claude Sonnet דרך OpenRouter · תקציב $3.00 · אישור לפני סיום" */
export function agentLine(agent: TaskAgent): string {
  return `${agent.model} דרך OpenRouter · תקציב ${usd(agent.budgetUsd)} · ${POLICY_LABELS[agent.approvalPolicy]}`;
}

/** "3 סוכני משנה · 14 צעדים" */
export function agentStats(agent: TaskAgent): string {
  const subs =
    agent.subAgents === 1 ? "סוכן משנה אחד" : `${agent.subAgents} סוכני משנה`;
  const steps = agent.steps === 1 ? "צעד אחד" : `${agent.steps} צעדים`;
  return `${subs} · ${steps}`;
}

/** Share of the budget spent, 0 to 100. */
export function spentPercent(agent: TaskAgent): number {
  if (agent.budgetUsd <= 0) return agent.costUsd > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, (agent.costUsd / agent.budgetUsd) * 100));
}

/** An agent still working can be stopped. */
export function canStop(status: Agent["status"]): boolean {
  return (
    status === "idle" || status === "running" || status === "awaiting_approval"
  );
}

export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 10_000;
export const COMMENT_MAX = 4_000;

const STATUSES = new Set<string>(BOARD_COLUMNS.map((c) => c.status));
const PRIORITIES = new Set<string>(TASK_PRIORITIES.map((p) => p.priority));
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validates a PATCH body. Returns null when anything in it is invalid or it is empty. */
export function parseTaskPatch(body: unknown): TaskPatch | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const patch: TaskPatch = {};

  if ("title" in b) {
    if (typeof b.title !== "string") return null;
    const title = b.title.trim().replace(/\s+/g, " ");
    if (!title || title.length > TITLE_MAX) return null;
    patch.title = title;
  }
  if ("description" in b) {
    if (b.description === null) patch.description = null;
    else if (typeof b.description === "string") {
      const d = b.description.trim();
      if (d.length > DESCRIPTION_MAX) return null;
      patch.description = d || null;
    } else return null;
  }
  if ("status" in b) {
    if (typeof b.status !== "string" || !STATUSES.has(b.status)) return null;
    patch.status = b.status as TaskPatch["status"];
  }
  if ("priority" in b) {
    if (typeof b.priority !== "string" || !PRIORITIES.has(b.priority))
      return null;
    patch.priority = b.priority as TaskPatch["priority"];
  }
  if ("dueDate" in b) {
    if (b.dueDate === null || b.dueDate === "") patch.dueDate = null;
    else if (
      typeof b.dueDate === "string" &&
      DATE.test(b.dueDate) &&
      !Number.isNaN(Date.parse(b.dueDate))
    )
      patch.dueDate = b.dueDate;
    else return null;
  }
  if ("assignee" in b) {
    const a = b.assignee as { kind?: unknown; id?: unknown } | null;
    if (a === null) patch.assignee = null;
    else if (
      a &&
      (a.kind === "human" || a.kind === "agent") &&
      typeof a.id === "string" &&
      UUID.test(a.id)
    )
      patch.assignee = { kind: a.kind, id: a.id };
    else return null;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Trimmed comment text, or null when empty or too long. */
export function parseCommentBody(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const text = (body as { body?: unknown }).body;
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  return trimmed && trimmed.length <= COMMENT_MAX ? trimmed : null;
}

/** "142" -> 142; anything that is not a positive whole number -> null. */
export function parseTaskNumber(id: string): number | null {
  if (!/^\d{1,9}$/.test(id)) return null;
  const n = Number(id);
  return n > 0 ? n : null;
}
