import { BOARD_COLUMNS } from "@/db/board";
import type { ListTask } from "@/db/task-list";

export const STATUS_LABEL = Object.fromEntries(
  BOARD_COLUMNS.map((c) => [c.status, c.label]),
) as Record<ListTask["status"], string>;

export const PRIORITY_LABEL: Record<ListTask["priority"], string> = {
  high: "גבוהה",
  medium: "בינונית",
  low: "נמוכה",
};

const STATUS_RANK = Object.fromEntries(
  BOARD_COLUMNS.map((c, i) => [c.status, i]),
) as Record<ListTask["status"], number>;

const PRIORITY_RANK: Record<ListTask["priority"], number> = {
  low: 0,
  medium: 1,
  high: 2,
};

export type SortKey =
  "number" | "title" | "assignee" | "status" | "priority" | "due" | "cost";
export type SortDir = "asc" | "desc";
export type Sort = { key: SortKey; dir: SortDir };

/** Column labels, also used by the "מיון: …" chip. */
export const SORT_LABEL: Record<SortKey, string> = {
  number: "#",
  title: "משימה",
  assignee: "מבצע",
  status: "סטטוס",
  priority: "עדיפות",
  due: "תאריך יעד",
  cost: "עלות AI",
};

/** The design's default: due date, open tasks first. */
export const DEFAULT_SORT: Sort = { key: "due", dir: "asc" };

const collator = new Intl.Collator("he");

/** Compares two values; null sorts last in both directions. */
function cmp<T extends string | number>(
  a: T | null,
  b: T | null,
  dir: SortDir,
): number {
  if (a === null || b === null) {
    return a === b ? 0 : a === null ? 1 : -1;
  }
  const d =
    typeof a === "string" && typeof b === "string"
      ? collator.compare(a, b)
      : (a as number) - (b as number);
  return dir === "asc" ? d : -d;
}

/**
 * Sorts a copy of `tasks`. Ties fall back to the task number. Sorting by due
 * date keeps done tasks at the end, as on screen 06.
 */
export function sortTasks(tasks: ListTask[], { key, dir }: Sort): ListTask[] {
  const by = (a: ListTask, b: ListTask): number => {
    switch (key) {
      case "number":
        return cmp(a.number, b.number, dir);
      case "title":
        return cmp(a.title, b.title, dir);
      case "assignee":
        return cmp(a.assigneeName, b.assigneeName, dir);
      case "status":
        return cmp(STATUS_RANK[a.status], STATUS_RANK[b.status], dir);
      case "priority":
        return cmp(PRIORITY_RANK[a.priority], PRIORITY_RANK[b.priority], dir);
      case "cost":
        return cmp(a.costUsd, b.costUsd, dir);
      case "due": {
        const done = Number(a.status === "done") - Number(b.status === "done");
        return done || cmp(a.dueDate, b.dueDate, dir);
      }
    }
  };
  return [...tasks].sort((a, b) => by(a, b) || a.number - b.number);
}

/** Clicking a header: a new column sorts ascending, the same column flips. */
export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key !== key) return { key, dir: "asc" };
  return { key, dir: current.dir === "asc" ? "desc" : "asc" };
}

export type Filters = {
  status: ListTask["status"] | "all";
  /** "all", "human", "agent", or an assignee's name. */
  assignee: string;
  priority: ListTask["priority"] | "all";
};

export const NO_FILTERS: Filters = {
  status: "all",
  assignee: "all",
  priority: "all",
};

export function filterTasks(tasks: ListTask[], f: Filters): ListTask[] {
  return tasks.filter(
    (t) =>
      (f.status === "all" || t.status === f.status) &&
      (f.priority === "all" || t.priority === f.priority) &&
      (f.assignee === "all" ||
        (f.assignee === "human" && t.assigneeKind === "human") ||
        (f.assignee === "agent" && t.assigneeKind === "agent") ||
        t.assigneeName === f.assignee),
  );
}

/** "$0.84", or "—" when no agent ran on the task. */
export function formatCost(usd: number | null): string {
  return usd === null ? "—" : `$${usd.toFixed(2)}`;
}

/** "8 משימות" / "משימה אחת". */
export function taskCountText(n: number): string {
  return n === 1 ? "משימה אחת" : `${n} משימות`;
}
