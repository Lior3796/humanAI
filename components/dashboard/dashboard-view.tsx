"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { DEMO_PROJECT_ID } from "@/components/app-shell/nav-items";
import { DEMO_TASK_NUMBER } from "@/components/app-shell/placeholder-data";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import type {
  DashboardActivity,
  DashboardApproval,
  DashboardData,
  DashboardTask,
} from "@/db/dashboard";
import {
  activityText,
  approvalLine,
  budgetPercent,
  formatAgo,
  formatDue,
  formatUsd,
  taskChip,
} from "@/lib/dashboard/format";
import { dashboardQuery } from "@/lib/dashboard/query";
import { cn } from "@/lib/utils";

/** How many rows of "my tasks" the card shows; "הכול" opens the rest. */
const MY_TASKS_ROWS = 4;

const sectionTitle = "font-display text-body font-black";
const sectionHead =
  "flex items-center justify-between border-b border-line px-4 py-3.5";

/** Screen 03: the main dashboard, from design/screens/03-dashboard.html. */
export function DashboardView() {
  const { data, isPending, isError, refetch } = useQuery(dashboardQuery);

  if (isPending) return <DashboardSkeleton />;
  if (isError) {
    return (
      <>
        <DashboardHeader breadcrumb="דשבורד" title="בוקר טוב" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את הדשבורד.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <Dashboard data={data} />;
}

function DashboardHeader({
  breadcrumb,
  title,
}: {
  breadcrumb: string;
  title: string;
}) {
  return (
    <PageHeader
      breadcrumb={breadcrumb}
      title={title}
      actions={
        <Link
          href={`/tasks/${DEMO_TASK_NUMBER}`}
          className={buttonVariants({ variant: "ink" })}
        >
          <Plus aria-hidden strokeWidth={1.5} />
          משימה חדשה
        </Link>
      }
    />
  );
}

/** The top bar and empty cards, while the data loads. */
export function DashboardSkeleton() {
  return (
    <>
      <DashboardHeader breadcrumb="דשבורד" title="בוקר טוב" />
      <PageBody>
        <div aria-busy="true" className="grid grid-cols-4 gap-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Card key={i} className="h-30.5" />
          ))}
        </div>
      </PageBody>
    </>
  );
}

export function Dashboard({ data }: { data: DashboardData }) {
  const pending = data.pendingApprovals;
  const oldest = pending.reduce<number | null>(
    (min, a) => (min === null || a.createdAtMs < min ? a.createdAtMs : min),
    null,
  );
  const budget = data.workspace.monthlyBudgetUsd;
  const spentPct = budgetPercent(data.monthCostUsd, budget);

  return (
    <>
      <DashboardHeader
        breadcrumb={`${data.workspace.name} / דשבורד`}
        title={`בוקר טוב, ${data.user.displayName}`}
      />
      <PageBody>
        <div className="grid grid-cols-4 gap-4">
          <StatCard
            label="המשימות שלי"
            value={data.myTasks.length}
            hint={`${data.myTasksDueToday} להיום`}
          />
          <StatCard
            label="סוכנים פעילים"
            value={data.activeAgents}
            hint={`${data.runningAgents} רצים עכשיו`}
          />
          <StatCard
            tone="ink"
            label="ממתינים לאישור"
            value={pending.length}
            hint={
              oldest === null
                ? "אין בקשות פתוחות"
                : `הישן: ${formatAgo(oldest, data.nowMs)}`
            }
          />
          <StatCard
            label="עלות AI החודש"
            value={formatUsd(data.monthCostUsd)}
            hint={`מתוך תקציב ${formatUsd(budget)}`}
            progress={spentPct}
            progressLabel={`${Math.round(spentPct)}% מהתקציב`}
          />
        </div>

        <div className="flex flex-wrap items-start gap-4">
          <MyTasks tasks={data.myTasks} today={data.today} />
          <PendingApprovals approvals={pending} />
        </div>

        <RecentActivity activity={data.activity} nowMs={data.nowMs} />
      </PageBody>
    </>
  );
}

function MyTasks({ tasks, today }: { tasks: DashboardTask[]; today: string }) {
  return (
    <Card
      role="region"
      aria-labelledby="my-tasks-title"
      className="min-w-0 grow-2 basis-130"
    >
      <div className={sectionHead}>
        <h2 id="my-tasks-title" className={sectionTitle}>
          המשימות שלי
        </h2>
        <Link
          href={`/projects/${DEMO_PROJECT_ID}/list`}
          className="text-small text-ink underline hover:text-muted"
        >
          הכול
        </Link>
      </div>
      {tasks.length === 0 ? (
        <p className="px-4 py-3 text-small text-muted">אין משימות פתוחות.</p>
      ) : (
        <ul>
          {tasks.slice(0, MY_TASKS_ROWS).map((task) => (
            <li key={task.number}>
              <TaskRow task={task} today={today} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TaskRow({ task, today }: { task: DashboardTask; today: string }) {
  const chip = taskChip(task);
  return (
    <Link
      href={`/tasks/${task.number}`}
      className="flex items-center gap-3 border-b border-line px-4 py-3 text-ink no-underline hover:bg-surface"
    >
      <span className="w-10 font-mono text-label font-normal text-muted">
        #{task.number}
      </span>
      <span className="flex-1 text-body font-medium">{task.title}</span>
      {task.assigneeKind ? (
        <Avatar
          kind={task.assigneeKind}
          name={task.assigneeName ?? undefined}
        />
      ) : null}
      <Badge variant={chip.ai ? "ai" : "default"}>{chip.label}</Badge>
      <span className="w-12 text-small text-muted">
        {formatDue(task.dueDate, today)}
      </span>
    </Link>
  );
}

function PendingApprovals({ approvals }: { approvals: DashboardApproval[] }) {
  return (
    <Card
      role="region"
      aria-labelledby="pending-approvals-title"
      className="min-w-0 grow basis-80"
    >
      <div className={sectionHead}>
        <h2 id="pending-approvals-title" className={sectionTitle}>
          ממתינים לאישור שלך
        </h2>
        <Badge variant="ink">{approvals.length}</Badge>
      </div>
      {approvals.length === 0 ? (
        <p className="border-b border-line px-4 py-3 text-small text-muted">
          אין בקשות שממתינות לך.
        </p>
      ) : (
        <ul>
          {approvals.map((approval) => (
            <li
              key={approval.id}
              className="flex items-center gap-2.5 border-b border-line px-4 py-3"
            >
              <Avatar kind="agent" name={approval.agentName} />
              <div className="min-w-0 flex-1">
                <div className="text-body font-medium">
                  {approval.agentName}
                </div>
                <div className="text-small text-muted">
                  {approvalLine(approval)}
                </div>
              </div>
              <span className="font-mono text-label font-normal text-muted">
                ${approval.costUsd}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="px-4 py-3">
        <Link
          href="/approvals"
          className={cn(buttonVariants(), "w-full justify-center")}
        >
          לתור האישורים
        </Link>
      </div>
    </Card>
  );
}

function RecentActivity({
  activity,
  nowMs,
}: {
  activity: DashboardActivity[];
  nowMs: number;
}) {
  return (
    <Card
      role="region"
      aria-labelledby="activity-title"
      className="flex flex-col gap-3 p-4"
    >
      <div className="flex justify-between">
        <h2 id="activity-title" className={sectionTitle}>
          פעילות אחרונה
        </h2>
        <span className="text-small text-muted">אנשים וסוכנים</span>
      </div>
      {activity.length === 0 ? (
        <p className="text-small text-muted">עוד אין פעילות.</p>
      ) : (
        <ul className="flex flex-col gap-2.5 text-body">
          {activity.map((item) => {
            const { text, file } = activityText(item);
            return (
              <li key={item.id} className="flex items-center gap-2.5">
                <Avatar kind={item.actorKind} name={item.actorName} />
                <span>
                  <b>{item.actorName}</b> {text}
                  {file ? (
                    <>
                      {" "}
                      <span className="font-mono text-mono">{file}</span>
                    </>
                  ) : null}
                </span>
                <span className="ms-auto text-label font-normal text-muted">
                  {formatAgo(item.atMs, nowMs)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
