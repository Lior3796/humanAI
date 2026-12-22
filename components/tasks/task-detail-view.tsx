"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, List, Network, Play, Plus, Square, X } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { AgentRunCard, chromeButton } from "@/components/ui/agent-run-card";
import { Avatar } from "@/components/ui/avatar";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { BoardCard } from "@/db/board";
import type { TaskDetail, TaskPatch } from "@/db/task-detail";
import { formatDue } from "@/lib/dashboard/format";
import {
  agentLine,
  agentStats,
  agentStatusLabel,
  canStop,
  COMMENT_MAX,
  DESCRIPTION_MAX,
  priorityLabel,
  spentPercent,
  statusLabel,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TITLE_MAX,
  usd,
} from "@/lib/tasks/format";
import {
  patchTask,
  postComment,
  stopAgents,
  taskQuery,
  taskQueryKey,
} from "@/lib/tasks/query";
import { useLiveComments } from "@/lib/tasks/use-live-comments";
import { cn } from "@/lib/utils";

const sectionTitle = "mb-2.5 font-display text-body font-black";
const fieldText =
  "box-border w-full rounded-sm border border-line bg-surface-raised px-3 font-sans text-ink placeholder:text-muted focus-visible:border-ink focus-visible:outline-none";
const plainSelect =
  "cursor-pointer appearance-none bg-transparent text-ink focus-visible:outline-2 focus-visible:outline-offset-2";

/** Screen 07: the task drawer, from design/screens/07-task-detail.html. */
export function TaskDetailView({ number }: { number: number }) {
  const { data, isPending, isError, refetch } = useQuery(taskQuery(number));

  if (isPending) return <TaskDetailSkeleton />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="פרויקטים" title={`משימה #${number}`} />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">לא הצלחנו לטעון את המשימה.</span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <TaskDetailScreen data={data} />;
}

/** The top bar and an empty drawer, while the data loads. */
export function TaskDetailSkeleton() {
  return (
    <>
      <PageHeader breadcrumb="פרויקטים" title="משימה" />
      <PageBody>
        <div aria-busy="true" className="flex items-start gap-6">
          <div className="h-60 grow basis-70 rounded-md bg-surface" />
          <Card className="h-160 grow-3 basis-160 rounded-lg" />
        </div>
      </PageBody>
    </>
  );
}

/** Saves inline edits with an optimistic update of the cached task. */
function useTaskEdit(number: number) {
  const queryClient = useQueryClient();
  const key = taskQueryKey(number);
  return useMutation({
    mutationFn: ({ target, patch }: { target: number; patch: TaskPatch }) =>
      patchTask(target, patch),
    onMutate: async ({ target, patch }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TaskDetail>(key);
      if (previous) {
        queryClient.setQueryData<TaskDetail>(
          key,
          applyPatch(previous, target, patch),
        );
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function applyPatch(
  data: TaskDetail,
  target: number,
  patch: TaskPatch,
): TaskDetail {
  if (target !== data.task.number) {
    return {
      ...data,
      subtasks: data.subtasks.map((s) =>
        s.number === target && patch.status
          ? { ...s, status: patch.status }
          : s,
      ),
    };
  }
  const { assignee, ...fields } = patch;
  const task = { ...data.task, ...fields };
  if (assignee !== undefined) {
    task.assignee = assignee
      ? (data.assignees.find(
          (a) => a.kind === assignee.kind && a.id === assignee.id,
        ) ?? null)
      : null;
  }
  return { ...data, task };
}

export function TaskDetailScreen({ data }: { data: TaskDetail }) {
  const { task, canEdit } = data;
  const edit = useTaskEdit(task.number);
  const save = (patch: TaskPatch, target = task.number) =>
    edit.mutate({ target, patch });
  useLiveComments(task.id, task.number);

  return (
    <>
      <PageHeader
        breadcrumb={`פרויקטים / ${task.projectName}`}
        title={task.projectName}
        actions={
          <Link
            href={`/projects/${task.projectId}/list`}
            className={buttonVariants()}
          >
            <List aria-hidden strokeWidth={1.5} />
            רשימה
          </Link>
        }
      />
      <PageBody>
        <div className="flex flex-wrap items-start gap-6">
          <PeerColumn status={task.status} cards={data.peers} />
          <article
            aria-labelledby="task-title"
            className="flex min-w-0 grow-3 basis-160 flex-col gap-5 rounded-lg border border-line bg-surface-raised p-6 text-ink shadow-drawer"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-mono text-muted">
                #{task.number}
              </span>
              <Link
                href={`/projects/${task.projectId}/board`}
                aria-label="סגירה"
                className={buttonVariants({ size: "icon" })}
              >
                <X aria-hidden strokeWidth={1.5} />
              </Link>
            </div>

            <EditableTitle
              title={task.title}
              canEdit={canEdit}
              onSave={(title) => save({ title })}
            />

            <MetaGrid data={data} onSave={save} />

            <EditableDescription
              description={task.description}
              canEdit={canEdit}
              onSave={(description) => save({ description })}
            />

            <AgentSection data={data} />

            <Subtasks
              data={data}
              onToggle={(n, done) =>
                save({ status: done ? "done" : "todo" }, n)
              }
            />

            <section aria-labelledby="artifacts-title">
              <h3 id="artifacts-title" className={sectionTitle}>
                תוצרים
              </h3>
              {data.artifacts.length === 0 ? (
                <p className="text-small text-muted">עוד אין תוצרים.</p>
              ) : (
                <ul className="flex flex-wrap gap-2.5">
                  {data.artifacts.map((a) => (
                    <li key={a.id}>
                      <Badge className="h-8 [&_svg]:size-3.5">
                        <FileText aria-hidden strokeWidth={1.5} />
                        {a.name}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Comments data={data} />
          </article>
        </div>
      </PageBody>
    </>
  );
}

/** The task's board column, faded behind the drawer. */
function PeerColumn({
  status,
  cards,
}: {
  status: TaskDetail["task"]["status"];
  cards: BoardCard[];
}) {
  return (
    <div aria-hidden="true" className="flex min-w-0 grow basis-70 opacity-45">
      <div className="flex w-full flex-col gap-2.5 rounded-md bg-surface p-3">
        <div className="text-body font-bold">{statusLabel(status)}</div>
        {cards.map((c) => (
          <div
            key={c.number}
            className="flex flex-col gap-2.5 rounded-md border border-line bg-surface-raised p-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-label font-normal text-muted">
                #{c.number}
              </span>
              {c.assigneeKind ? (
                <Avatar
                  kind={c.assigneeKind}
                  name={c.assigneeName ?? undefined}
                />
              ) : null}
            </div>
            <div className="text-body font-medium">{c.title}</div>
            {c.chip || c.costUsd ? (
              <div className="flex items-center justify-between">
                {c.chip ? (
                  <Badge variant={c.chip.startsWith("רץ") ? "ai" : "default"}>
                    {c.chip}
                  </Badge>
                ) : (
                  <span />
                )}
                {c.costUsd ? (
                  <span className="font-mono text-label font-normal text-muted">
                    ${c.costUsd}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function EditableTitle({
  title,
  canEdit,
  onSave,
}: {
  title: string;
  canEdit: boolean;
  onSave: (title: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    const commit = (value: string) => {
      setEditing(false);
      const next = value.trim();
      if (next && next !== title) onSave(next);
    };
    return (
      <Input
        aria-label="כותרת המשימה"
        defaultValue={title}
        maxLength={TITLE_MAX}
        autoFocus
        className="font-display text-h2 font-black"
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") commit(e.currentTarget.value);
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  }
  return (
    <h2 id="task-title" className="text-h2 font-black">
      {canEdit ? (
        <button
          type="button"
          title="עריכת כותרת"
          onClick={() => setEditing(true)}
          className="cursor-text text-start hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {title}
        </button>
      ) : (
        title
      )}
    </h2>
  );
}

function EditableDescription({
  description,
  canEdit,
  onSave,
}: {
  description: string | null;
  canEdit: boolean;
  onSave: (description: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    const commit = (value: string) => {
      setEditing(false);
      const next = value.trim() || null;
      if (next !== description) onSave(next);
    };
    return (
      <textarea
        aria-label="תיאור המשימה"
        defaultValue={description ?? ""}
        maxLength={DESCRIPTION_MAX}
        autoFocus
        rows={4}
        className={cn(fieldText, "py-2.5 text-body leading-6")}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
            commit(e.currentTarget.value);
        }}
      />
    );
  }
  if (!canEdit) {
    return description ? (
      <p className="text-body leading-6 whitespace-pre-line">{description}</p>
    ) : null;
  }
  return (
    <button
      type="button"
      title="עריכת תיאור"
      onClick={() => setEditing(true)}
      className={cn(
        "cursor-text text-start text-body leading-6 whitespace-pre-line hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2",
        !description && "text-muted",
      )}
    >
      {description ?? "הוספת תיאור"}
    </button>
  );
}

function MetaGrid({
  data,
  onSave,
}: {
  data: TaskDetail;
  onSave: (patch: TaskPatch) => void;
}) {
  const { task, canEdit } = data;
  const assigneeValue = task.assignee
    ? `${task.assignee.kind}:${task.assignee.id}`
    : "";
  return (
    <div className="grid grid-cols-4 gap-3 text-small">
      <div>
        <div className="text-muted">סטטוס</div>
        {canEdit ? (
          <select
            aria-label="סטטוס"
            value={task.status}
            onChange={(e) =>
              onSave({ status: e.target.value as TaskPatch["status"] })
            }
            className={cn(badgeVariants(), plainSelect, "bg-surface")}
          >
            {TASK_STATUSES.map((s) => (
              <option key={s.status} value={s.status}>
                {s.label}
              </option>
            ))}
          </select>
        ) : (
          <Badge>{statusLabel(task.status)}</Badge>
        )}
      </div>
      <div>
        <div className="text-muted">מבצע</div>
        <span className="inline-flex items-center gap-1.5">
          {task.assignee ? (
            <Avatar kind={task.assignee.kind} name={task.assignee.name} />
          ) : null}
          {canEdit ? (
            <select
              aria-label="מבצע"
              value={assigneeValue}
              onChange={(e) => {
                const [kind, id] = e.target.value.split(":");
                onSave({
                  assignee:
                    kind && id ? { kind: kind as "human" | "agent", id } : null,
                });
              }}
              className={plainSelect}
            >
              <option value="">ללא</option>
              {data.assignees.map((a) => (
                <option key={`${a.kind}:${a.id}`} value={`${a.kind}:${a.id}`}>
                  {a.name}
                </option>
              ))}
            </select>
          ) : (
            (task.assignee?.name ?? "ללא")
          )}
        </span>
      </div>
      <div>
        <div className="text-muted">עדיפות</div>
        {canEdit ? (
          <select
            aria-label="עדיפות"
            value={task.priority}
            onChange={(e) =>
              onSave({ priority: e.target.value as TaskPatch["priority"] })
            }
            className={plainSelect}
          >
            {TASK_PRIORITIES.map((p) => (
              <option key={p.priority} value={p.priority}>
                {p.label}
              </option>
            ))}
          </select>
        ) : (
          priorityLabel(task.priority)
        )}
      </div>
      <div>
        <div className="text-muted">יעד</div>
        <DueField
          dueDate={task.dueDate}
          today={data.today}
          canEdit={canEdit}
          onSave={(dueDate) => onSave({ dueDate })}
        />
      </div>
    </div>
  );
}

function DueField({
  dueDate,
  today,
  canEdit,
  onSave,
}: {
  dueDate: string | null;
  today: string;
  canEdit: boolean;
  onSave: (dueDate: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const shown = formatDue(dueDate, today) || "ללא";
  if (!canEdit) return <>{shown}</>;
  if (editing) {
    return (
      <input
        type="date"
        aria-label="יעד"
        defaultValue={dueDate ?? ""}
        autoFocus
        className={cn(fieldText, "min-h-7 px-1.5 text-small")}
        onBlur={(e) => {
          setEditing(false);
          const next = e.currentTarget.value || null;
          if (next !== dueDate) onSave(next);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    );
  }
  return (
    <button
      type="button"
      title="עריכת יעד"
      onClick={() => setEditing(true)}
      className="cursor-pointer text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {shown}
    </button>
  );
}

function AgentSection({ data }: { data: TaskDetail }) {
  const { agent, task, canEdit } = data;
  const queryClient = useQueryClient();
  const stop = useMutation({
    mutationFn: () => stopAgents(task.number),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: taskQueryKey(task.number) }),
  });

  if (!agent) {
    return canEdit ? (
      <Link
        href={`/tasks/${task.number}/agent/new`}
        className={cn(buttonVariants({ variant: "signal" }), "self-start")}
      >
        <Plus aria-hidden strokeWidth={1.5} />
        הוספת סוכן
      </Link>
    ) : null;
  }

  const pct = spentPercent(agent);
  return (
    <AgentRunCard
      name={agent.name}
      description={agentLine(agent)}
      status={agentStatusLabel(agent.status)}
      live={agent.status === "running"}
      progress={pct}
      progressLabel={`${Math.round(pct)}% מהתקציב`}
      stats={agentStats(agent)}
      cost={`${usd(agent.costUsd)} / ${usd(agent.budgetUsd)}`}
      actions={
        <>
          {agent.runId ? (
            <Link
              href={`/runs/${agent.runId}`}
              className={buttonVariants({ variant: "signal" })}
            >
              <Play aria-hidden strokeWidth={1.5} />
              לצפייה בריצה
            </Link>
          ) : null}
          <Link href={`/tasks/${task.number}/agents`} className={chromeButton}>
            <Network aria-hidden strokeWidth={1.5} />
            עץ סוכנים
          </Link>
          {canEdit && canStop(agent.status) ? (
            <button
              type="button"
              className={chromeButton}
              disabled={stop.isPending}
              onClick={() => stop.mutate()}
            >
              <Square aria-hidden strokeWidth={1.5} />
              עצירה
            </button>
          ) : null}
        </>
      }
    />
  );
}

function Subtasks({
  data,
  onToggle,
}: {
  data: TaskDetail;
  onToggle: (number: number, done: boolean) => void;
}) {
  const { subtasks, canEdit } = data;
  if (subtasks.length === 0) return null;
  const done = subtasks.filter((s) => s.status === "done").length;
  return (
    <section aria-labelledby="subtasks-title">
      <h3 id="subtasks-title" className={sectionTitle}>
        תתי משימות{" "}
        <span className="font-normal text-muted">
          {done}/{subtasks.length}
        </span>
      </h3>
      <ul className="flex flex-col gap-1.5 text-body">
        {subtasks.map((s) => (
          <li key={s.number}>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={s.status === "done"}
                disabled={!canEdit}
                onChange={(e) => onToggle(s.number, e.target.checked)}
                className="accent-ink"
              />
              {s.title}
              {s.assigneeKind ? (
                <Avatar
                  kind={s.assigneeKind}
                  name={s.assigneeName ?? undefined}
                  size="sm"
                  className="ms-auto"
                />
              ) : null}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Comments({ data }: { data: TaskDetail }) {
  const { task, comments, canEdit } = data;
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: (body: string) => postComment(task.number, body),
    onSuccess: () => setError(null),
    onError: () => setError("לא הצלחנו לשלוח את התגובה."),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: taskQueryKey(task.number) }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") ?? "").trim();
    if (!body) return;
    send.mutate(body, { onSuccess: () => form.reset() });
  }

  return (
    <section aria-labelledby="comments-title">
      <h3 id="comments-title" className={sectionTitle}>
        תגובות
      </h3>
      <div className="flex flex-col gap-3 text-body">
        {comments.length === 0 ? (
          <p className="text-small text-muted">עוד אין תגובות.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {comments.map((c) => (
              <li key={c.id} className="flex gap-2.5">
                <Avatar kind={c.authorKind} name={c.authorName} />
                <div>
                  <b>{c.authorName}</b>{" "}
                  <span className="text-label font-normal text-muted">
                    {c.time}
                  </span>
                  <div className="whitespace-pre-line">{c.body}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <form onSubmit={submit} className="flex gap-2">
            <Input
              name="body"
              aria-label="תגובה"
              placeholder="כתוב תגובה, או @סוכן כדי לתת לו הוראה"
              maxLength={COMMENT_MAX}
              autoComplete="off"
              className="flex-1"
            />
            <Button
              type="submit"
              variant="ink"
              size="lg"
              disabled={send.isPending}
            >
              שליחה
            </Button>
          </form>
        ) : null}
        {error ? (
          <p role="alert" className="text-label text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
