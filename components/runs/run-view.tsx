"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Network, Play, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RunLog } from "@/components/ui/run-log";
import type { RunViewData } from "@/db/run-view";
import {
  budgetShare,
  formatRunUsd,
  formatStepTime,
  formatTokens,
  isLive,
  logCaption,
  runChip,
} from "@/lib/runs/format";
import {
  postContinue,
  postRerun,
  postStopRun,
  runQuery,
  runQueryKey,
} from "@/lib/runs/query";
import { sidebarQueryKey } from "@/lib/sidebar/query";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const cardTitle = "font-display text-body font-black";

const ACTION_ERRORS: Record<string, string> = {
  not_live: "הריצה כבר לא פעילה.",
  not_startable: "אי אפשר להריץ מחדש: לסוכן כבר יש ריצה פעילה.",
  not_pending: "הבקשה כבר טופלה.",
};

/** Screen 09: a live agent run, from design/screens/09-agent-run.html. */
export function RunView({ runId }: { runId: string }) {
  const { data, isPending, isError, refetch } = useQuery({
    ...runQuery(runId),
    // Realtime does the work; polling only covers a dropped connection.
    refetchInterval: (q) =>
      q.state.data && isLive(q.state.data.run.status) ? 10_000 : false,
  });
  useRunRealtime(runId, data?.run.taskId);

  // The run asked for approval, or its request was decided: update the badge.
  const queryClient = useQueryClient();
  const pendingApprovalId = data?.pendingApprovalId;
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: sidebarQueryKey });
  }, [queryClient, pendingApprovalId]);

  if (isPending) return <RunSkeleton />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="ריצה" title="ריצת סוכן" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">לא הצלחנו לטעון את הריצה.</span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <Run data={data} />;
}

export function RunSkeleton() {
  return (
    <>
      <PageHeader breadcrumb="ריצה" title="ריצת סוכן" />
      <PageBody>
        <div aria-busy="true" className="flex flex-wrap items-start gap-4">
          <div className="h-60 min-w-0 grow-2 basis-140 rounded-md bg-chrome" />
          <Card className="h-60 min-w-0 grow basis-75" />
        </div>
      </PageBody>
    </>
  );
}

/**
 * New log lines and run changes (this run and its sub-agent runs) refetch the
 * page through Supabase Realtime, so a step shows within a second.
 */
function useRunRealtime(runId: string, taskId: string | undefined) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!taskId) return;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return; // Supabase is not configured (tests, previews).
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    const refetch = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          void queryClient.invalidateQueries({ queryKey: runQueryKey(runId) }),
        100,
      );
    };

    void (async () => {
      // Realtime applies RLS with the token it joins with: load the session
      // first, or the channel joins as anon and receives nothing.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session)
        await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = supabase
        .channel(`run:${runId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "run_steps",
            filter: `run_id=eq.${runId}`,
          },
          refetch,
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "agent_runs",
            filter: `task_id=eq.${taskId}`,
          },
          refetch,
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [queryClient, runId, taskId]);
}

export function Run({ data }: { data: RunViewData }) {
  const { run } = data;
  const queryClient = useQueryClient();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const live = isLive(run.status);
  const waiting = run.status === "awaiting_approval" && data.pendingApprovalId;

  const onError = (err: Error) =>
    setError(ACTION_ERRORS[err.message] ?? "הפעולה נכשלה. נסה שוב.");
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: runQueryKey(run.id) });

  const stop = useMutation({
    mutationFn: () => postStopRun(run.id),
    onMutate: () => setError(null),
    onError,
    onSettled: refresh,
  });
  const resume = useMutation({
    mutationFn: () => postContinue(data.pendingApprovalId!),
    onMutate: () => setError(null),
    onError,
    onSettled: refresh,
  });
  const rerun = useMutation({
    mutationFn: () => postRerun(run.agentId),
    onMutate: () => setError(null),
    onError,
    onSuccess: (newRunId) => router.push(`/runs/${newRunId}`),
  });
  const busy = stop.isPending || resume.isPending || rerun.isPending;

  return (
    <>
      <PageHeader
        breadcrumb={`משימה #${run.taskNumber} / ${run.taskTitle}`}
        title={`ריצה #${run.number} · ${run.agentName}`}
        actions={
          <>
            {waiting ? (
              <Button
                disabled={!data.canControl || busy}
                onClick={() => resume.mutate()}
              >
                <Play aria-hidden strokeWidth={1.5} />
                המשך
              </Button>
            ) : (
              <Button
                disabled={!data.canControl || busy || live}
                title={live ? "אפשר להריץ מחדש אחרי שהריצה נגמרת" : undefined}
                onClick={() => rerun.mutate()}
              >
                <Play aria-hidden strokeWidth={1.5} />
                הרצה מחדש
              </Button>
            )}
            <Button
              variant="ink"
              disabled={!data.canControl || busy || !live}
              onClick={() => stop.mutate()}
            >
              <Square aria-hidden strokeWidth={1.5} />
              עצירה
            </Button>
          </>
        }
      />
      <PageBody>
        {error ? (
          <Card role="alert" className="p-4 text-body text-danger">
            {error}
          </Card>
        ) : null}
        <div className="flex flex-wrap items-start gap-4">
          <RunLog
            className="min-w-0 grow-2 basis-140"
            live={live}
            caption={logCaption(data.steps.length, run.status, run.error)}
            entries={data.steps.map((s) => ({
              id: s.id,
              time: formatStepTime(s.atMs),
              kind: s.kind,
              content: s.content,
            }))}
          />
          <aside className="flex min-w-0 grow basis-75 flex-col gap-4">
            <UsageCard run={run} />
            <SubagentsCard data={data} />
            <ArtifactsCard artifacts={data.artifacts} />
          </aside>
        </div>
      </PageBody>
    </>
  );
}

function UsageCard({ run }: { run: RunViewData["run"] }) {
  const pct = budgetShare(run.costUsd, run.budgetUsd);
  const row = "flex justify-between text-small";
  return (
    <Card
      role="region"
      aria-labelledby="usage-title"
      className="flex flex-col gap-3 p-4"
    >
      <h2 id="usage-title" className={cardTitle}>
        עלות ושימוש
      </h2>
      <div className="flex items-center justify-between">
        <span className="text-small text-muted">עלות עד עכשיו</span>
        <span className="font-mono text-body font-medium">
          {formatRunUsd(run.costUsd)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-label={`${Math.round(pct)}% מהתקציב`}
        className="h-1.5 rounded-pill bg-surface"
      >
        <div
          className="h-1.5 rounded-pill bg-ink"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className={row}>
        <span className="text-muted">טוקנים נכנסים</span>
        <span className="font-mono">{formatTokens(run.inputTokens)}</span>
      </div>
      <div className={row}>
        <span className="text-muted">טוקנים יוצאים</span>
        <span className="font-mono">{formatTokens(run.outputTokens)}</span>
      </div>
      <div className={row}>
        <span className="text-muted">תקציב</span>
        <span className="font-mono">{formatRunUsd(run.budgetUsd)}</span>
      </div>
    </Card>
  );
}

function SubagentsCard({ data }: { data: RunViewData }) {
  return (
    <Card
      role="region"
      aria-labelledby="subagents-title"
      className="flex flex-col gap-2.5 p-4"
    >
      <h2 id="subagents-title" className={cardTitle}>
        סוכני משנה
      </h2>
      {data.subagents.length === 0 ? (
        <p className="text-small text-muted">הריצה לא יצרה סוכני משנה.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {data.subagents.map((s) => {
            const chip = runChip(s.status);
            return (
              <li key={s.runId}>
                <Link
                  href={`/runs/${s.runId}`}
                  className="flex items-center gap-2 text-body text-ink no-underline hover:text-muted"
                >
                  <Avatar kind="agent" name={s.agentName} />
                  <span className="flex-1">{s.agentName}</span>
                  <Badge variant={chip.ai ? "ai" : "default"}>
                    {chip.label}
                  </Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Link
        href={`/tasks/${data.run.taskNumber}/agents`}
        className={cn(buttonVariants(), "justify-center")}
      >
        <Network aria-hidden strokeWidth={1.5} />
        לעץ המלא
      </Link>
    </Card>
  );
}

function ArtifactsCard({ artifacts }: { artifacts: RunViewData["artifacts"] }) {
  return (
    <Card
      role="region"
      aria-labelledby="artifacts-title"
      className="flex flex-col gap-2 p-4"
    >
      <h2 id="artifacts-title" className={cardTitle}>
        תוצרים
      </h2>
      {artifacts.length === 0 ? (
        <p className="text-small text-muted">עוד אין תוצרים.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {artifacts.map((a) => (
            <li key={a.id}>
              <Badge className="h-8 [&_svg]:size-3.5">
                <FileText aria-hidden strokeWidth={1.5} />
                {a.name}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
