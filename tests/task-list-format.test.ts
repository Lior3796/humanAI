import { describe, expect, it } from "vitest";
import type { ListTask } from "@/db/task-list";
import {
  DEFAULT_SORT,
  filterTasks,
  formatCost,
  nextSort,
  NO_FILTERS,
  sortTasks,
  taskCountText,
  type SortKey,
} from "@/lib/task-list/format";

const task = (t: Partial<ListTask> & { number: number }): ListTask => ({
  title: `משימה ${t.number}`,
  status: "todo",
  priority: "medium",
  dueDate: null,
  assigneeKind: null,
  assigneeName: null,
  costUsd: null,
  ...t,
});

const tasks: ListTask[] = [
  task({
    number: 138,
    title: "לסגור הצעת מחיר",
    status: "in_progress",
    priority: "high",
    dueDate: "2026-12-21",
    assigneeKind: "human",
    assigneeName: "ליאור",
  }),
  task({
    number: 142,
    title: "מחקר מתחרים",
    status: "in_progress",
    priority: "high",
    dueDate: "2026-12-22",
    assigneeKind: "agent",
    assigneeName: "סוכן מחקר",
    costUsd: 0.84,
  }),
  task({
    number: 147,
    title: "כתיבת דף נחיתה",
    status: "awaiting_approval",
    dueDate: "2026-12-24",
    assigneeKind: "agent",
    assigneeName: "סוכן תוכן",
    costUsd: 1.92,
  }),
  task({
    number: 139,
    title: "מחקר מילות מפתח",
    status: "done",
    dueDate: "2026-12-18",
    assigneeKind: "agent",
    assigneeName: "סוכן מחקר",
    costUsd: 0.66,
  }),
  task({ number: 155, title: "סיכום פגישת צוות", priority: "low" }),
];

const order = (key: SortKey, dir: "asc" | "desc" = "asc") =>
  sortTasks(tasks, { key, dir }).map((t) => t.number);

describe("sortTasks", () => {
  it("defaults to due date with done tasks last, no date after dated", () => {
    expect(sortTasks(tasks, DEFAULT_SORT).map((t) => t.number)).toEqual([
      138, 142, 147, 155, 139,
    ]);
  });

  it("sorts by every column, both ways", () => {
    expect(order("number")).toEqual([138, 139, 142, 147, 155]);
    expect(order("number", "desc")).toEqual([155, 147, 142, 139, 138]);
    expect(order("title")).toEqual([147, 138, 139, 142, 155]);
    // Nobody assigned sorts last both ways.
    expect(order("assignee")).toEqual([138, 139, 142, 147, 155]);
    expect(order("assignee", "desc")).toEqual([147, 139, 142, 138, 155]);
    expect(order("status")).toEqual([155, 138, 142, 147, 139]);
    expect(order("priority")).toEqual([155, 139, 147, 138, 142]);
    expect(order("priority", "desc")).toEqual([138, 142, 139, 147, 155]);
    // No cost sorts last both ways.
    expect(order("cost")).toEqual([139, 142, 147, 138, 155]);
    expect(order("cost", "desc")).toEqual([147, 142, 139, 138, 155]);
  });
});

describe("nextSort", () => {
  it("starts a new column ascending and flips the same one", () => {
    expect(nextSort(DEFAULT_SORT, "cost")).toEqual({ key: "cost", dir: "asc" });
    expect(nextSort({ key: "cost", dir: "asc" }, "cost")).toEqual({
      key: "cost",
      dir: "desc",
    });
  });
});

describe("filterTasks", () => {
  it("filters by status, priority, kind and person", () => {
    const n = (f: Partial<typeof NO_FILTERS>) =>
      filterTasks(tasks, { ...NO_FILTERS, ...f }).map((t) => t.number);
    expect(n({})).toHaveLength(5);
    expect(n({ status: "in_progress" })).toEqual([138, 142]);
    expect(n({ priority: "low" })).toEqual([155]);
    expect(n({ assignee: "human" })).toEqual([138]);
    expect(n({ assignee: "agent" })).toEqual([142, 147, 139]);
    expect(n({ assignee: "סוכן מחקר" })).toEqual([142, 139]);
  });
});

describe("text", () => {
  it("formats cost and counts", () => {
    expect(formatCost(0.84)).toBe("$0.84");
    expect(formatCost(null)).toBe("—");
    expect(taskCountText(8)).toBe("8 משימות");
    expect(taskCountText(1)).toBe("משימה אחת");
  });
});
