"use client";

import { useQuery } from "@tanstack/react-query";
import { Kanban, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { DEMO_TASK_NUMBER } from "@/components/app-shell/placeholder-data";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DataTable,
  DataTableCell,
  DataTableHead,
  DataTableSortHead,
} from "@/components/ui/data-table";
import { BOARD_COLUMNS } from "@/db/board";
import type { ListTask, TaskListData } from "@/db/task-list";
import { formatDue } from "@/lib/dashboard/format";
import {
  DEFAULT_SORT,
  filterTasks,
  formatCost,
  nextSort,
  NO_FILTERS,
  PRIORITY_LABEL,
  SORT_LABEL,
  sortTasks,
  STATUS_LABEL,
  taskCountText,
  type Filters,
  type Sort,
  type SortKey,
} from "@/lib/task-list/format";
import { taskListQuery } from "@/lib/task-list/query";
import { cn } from "@/lib/utils";

/** Screen 06: a project's tasks as a table, from design/screens/06-board-list.html. */
export function TaskListView({ projectId }: { projectId: string }) {
  const { data, isPending, isError, refetch } = useQuery(
    taskListQuery(projectId),
  );

  if (isPending) return <TaskListSkeleton projectId={projectId} />;
  if (isError) {
    return (
      <>
        <TaskListHeader projectId={projectId} breadcrumb="פרויקטים" title="" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את המשימות.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <TaskList data={data} />;
}

function TaskListHeader({
  projectId,
  breadcrumb,
  title,
}: {
  /** Without it (while loading) the top bar has no actions. */
  projectId?: string;
  breadcrumb: string;
  title: string;
}) {
  return (
    <PageHeader
      breadcrumb={breadcrumb}
      title={title}
      actions={
        projectId === undefined ? null : (
          <>
            <Link
              href={`/projects/${projectId}/board`}
              className={buttonVariants()}
            >
              <Kanban aria-hidden strokeWidth={1.5} />
              לוח
            </Link>
            <Link
              href={`/tasks/${DEMO_TASK_NUMBER}`}
              className={buttonVariants({ variant: "ink" })}
            >
              <Plus aria-hidden strokeWidth={1.5} />
              משימה
            </Link>
          </>
        )
      }
    />
  );
}

/** The top bar and an empty table, while the data loads. */
export function TaskListSkeleton({ projectId }: { projectId?: string }) {
  return (
    <>
      <TaskListHeader projectId={projectId} breadcrumb="פרויקטים" title="" />
      <PageBody>
        <Card aria-busy="true" className="h-100" />
      </PageBody>
    </>
  );
}

const COLUMNS: SortKey[] = [
  "number",
  "title",
  "assignee",
  "status",
  "priority",
  "due",
  "cost",
];

/** Short header labels; the sort chip uses the longer SORT_LABEL. */
const HEAD_LABEL: Record<SortKey, string> = { ...SORT_LABEL, due: "יעד" };

export function TaskList({ data }: { data: TaskListData }) {
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  const rows = useMemo(
    () => sortTasks(filterTasks(data.tasks, filters), sort),
    [data.tasks, filters, sort],
  );
  const assignees = useMemo(
    () =>
      [
        ...new Set(
          data.tasks.flatMap((t) => (t.assigneeName ? [t.assigneeName] : [])),
        ),
      ].sort((a, b) => a.localeCompare(b, "he")),
    [data.tasks],
  );

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }));

  function toggle(number: number) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(number)) next.delete(number);
      else next.add(number);
      return next;
    });
  }

  return (
    <>
      <TaskListHeader
        projectId={data.project.id}
        breadcrumb={`פרויקטים / ${data.project.name} / רשימה`}
        title={data.project.name}
      />
      <PageBody>
        <div className="flex flex-wrap items-center gap-2">
          <ChipSelect
            label="סינון לפי סטטוס"
            value={filters.status}
            onChange={(v) => setFilter("status", v as Filters["status"])}
          >
            <option value="all">סטטוס: הכול</option>
            {BOARD_COLUMNS.map((c) => (
              <option key={c.status} value={c.status}>
                סטטוס: {c.label}
              </option>
            ))}
          </ChipSelect>
          <ChipSelect
            label="סינון לפי מבצע"
            value={filters.assignee}
            onChange={(v) => setFilter("assignee", v)}
          >
            <option value="all">מבצע: הכול</option>
            <option value="human">מבצע: רק אנשים</option>
            <option value="agent">מבצע: רק סוכנים</option>
            {assignees.map((name) => (
              <option key={name} value={name}>
                מבצע: {name}
              </option>
            ))}
          </ChipSelect>
          <ChipSelect
            label="סינון לפי עדיפות"
            value={filters.priority}
            onChange={(v) => setFilter("priority", v as Filters["priority"])}
          >
            <option value="all">עדיפות: הכול</option>
            {(["high", "medium", "low"] as const).map((p) => (
              <option key={p} value={p}>
                עדיפות: {PRIORITY_LABEL[p]}
              </option>
            ))}
          </ChipSelect>
          <ChipSelect
            label="מיון"
            value={sort.key}
            onChange={(v) => setSort({ key: v as SortKey, dir: "asc" })}
          >
            {COLUMNS.map((key) => (
              <option key={key} value={key}>
                מיון: {SORT_LABEL[key]}
              </option>
            ))}
          </ChipSelect>
          <span aria-live="polite" className="ms-auto text-small text-muted">
            {taskCountText(rows.length)}
          </span>
        </div>

        <DataTable className="min-w-215" aria-label="משימות">
          <thead>
            <tr>
              <DataTableHead className="w-8">
                <span className="sr-only">בחירה</span>
              </DataTableHead>
              {COLUMNS.map((key) => (
                <DataTableSortHead
                  key={key}
                  direction={sort.key === key ? sort.dir : undefined}
                  onSort={() => setSort((s) => nextSort(s, key))}
                >
                  {HEAD_LABEL[key]}
                </DataTableSortHead>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((task) => (
              <TaskRow
                key={task.number}
                task={task}
                today={data.today}
                selected={selected.has(task.number)}
                onToggle={() => toggle(task.number)}
              />
            ))}
            {rows.length === 0 ? (
              <tr>
                <DataTableCell colSpan={8} className="text-small text-muted">
                  אין משימות שמתאימות לסינון.
                </DataTableCell>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
      </PageBody>
    </>
  );
}

function TaskRow({
  task,
  today,
  selected,
  onToggle,
}: {
  task: ListTask;
  today: string;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <tr className={cn(selected && "bg-surface")}>
      <DataTableCell>
        <input
          type="checkbox"
          aria-label={`בחירה: #${task.number}`}
          checked={selected}
          onChange={onToggle}
          className="accent-ink"
        />
      </DataTableCell>
      <DataTableCell className="font-mono text-label font-normal text-muted">
        #{task.number}
      </DataTableCell>
      <DataTableCell className="font-medium">
        <Link
          href={`/tasks/${task.number}`}
          className="text-ink no-underline hover:text-muted"
        >
          {task.title}
        </Link>
      </DataTableCell>
      <DataTableCell>
        {task.assigneeKind ? (
          <span className="inline-flex items-center gap-2">
            <Avatar
              kind={task.assigneeKind}
              name={task.assigneeName ?? undefined}
            />
            {task.assigneeName}
          </span>
        ) : (
          <span className="text-muted">—</span>
        )}
      </DataTableCell>
      <DataTableCell>
        <Badge
          variant={task.status === "awaiting_approval" ? "ink" : "default"}
        >
          {STATUS_LABEL[task.status]}
        </Badge>
      </DataTableCell>
      <DataTableCell>{PRIORITY_LABEL[task.priority]}</DataTableCell>
      <DataTableCell className="text-muted">
        {formatDue(task.dueDate, today)}
      </DataTableCell>
      <DataTableCell className="font-mono text-mono">
        {formatCost(task.costUsd)}
      </DataTableCell>
    </tr>
  );
}

/** A filter or sort chip: a native select drawn as a `.chip`. */
function ChipSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        badgeVariants(),
        "field-sizing-content cursor-pointer appearance-none font-sans focus-visible:outline-2 focus-visible:outline-offset-2",
        value !== "all" && value !== "due" && "border-ink",
      )}
    >
      {children}
    </select>
  );
}
