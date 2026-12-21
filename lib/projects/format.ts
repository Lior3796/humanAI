import type { ProjectSummary } from "@/db/projects";

/** The longest project name we accept. */
export const PROJECT_NAME_MAX = 80;

/** Trims and collapses whitespace; anything that is not a string becomes "". */
export function normalizeProjectName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function isValidProjectName(name: string): boolean {
  return name.length > 0 && name.length <= PROJECT_NAME_MAX;
}

/** "24 משימות · 3 סוכנים פעילים", as on the cards of screen 04. */
export function projectMeta(p: ProjectSummary): string {
  const tasks = p.taskCount === 1 ? "משימה אחת" : `${p.taskCount} משימות`;
  let agents: string;
  if (p.activeAgents === 1) agents = "1 סוכן פעיל";
  else if (p.activeAgents > 1) agents = `${p.activeAgents} סוכנים פעילים`;
  else if (p.agentCount > 0) agents = "אין סוכנים פעילים";
  else agents = "ללא סוכנים";
  return `${tasks} · ${agents}`;
}

/** Done top-level tasks out of all of them, 0 to 100, rounded. */
export function projectProgress(p: ProjectSummary): number {
  if (p.taskCount === 0) return 0;
  return Math.round((p.doneCount / p.taskCount) * 100);
}

export type ProjectFilter = "all" | "active_agents" | "mine";

export const PROJECT_FILTERS: { id: ProjectFilter; label: string }[] = [
  { id: "all", label: "הכול" },
  { id: "active_agents", label: "עם סוכנים פעילים" },
  { id: "mine", label: "שלי" },
];

export function matchesFilter(p: ProjectSummary, filter: ProjectFilter) {
  if (filter === "active_agents") return p.activeAgents > 0;
  if (filter === "mine") return p.mine;
  return true;
}
