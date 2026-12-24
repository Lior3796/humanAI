"use client";

import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Check } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { ApprovalItem } from "@/components/ui/approval-item";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ApprovalItemData, ApprovalsData, Decision } from "@/db/approvals";
import {
  APPROVAL_TABS,
  approvalTaskLine,
  approvalTitle,
  decisionLine,
  NOTE_MAX,
  type ApprovalTab,
} from "@/lib/approvals/format";
import {
  approvalsQuery,
  approvalsQueryKey,
  decisionMutationKey,
  postDecision,
} from "@/lib/approvals/query";
import { formatAgo } from "@/lib/dashboard/format";
import { sidebarQueryKey } from "@/lib/sidebar/query";
import { cn } from "@/lib/utils";

const TITLE = "תור אישורים";

/** Screen 11: the approvals queue, from design/screens/11-approvals.html. */
export function ApprovalsView() {
  const deciding = useIsMutating({ mutationKey: decisionMutationKey }) > 0;
  const { data, isError, refetch } = useQuery({
    ...approvalsQuery,
    enabled: !deciding,
  });

  // A failed background refetch keeps the queue (and a half-typed note).
  if (data) return <Approvals data={data} />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="אישורים" title={TITLE} />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את תור האישורים.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <ApprovalsSkeleton />;
}

/** The top bar and empty items, while the data loads. */
export function ApprovalsSkeleton() {
  return (
    <>
      <PageHeader breadcrumb="אישורים" title={TITLE} />
      <PageBody>
        <div aria-busy="true" className="flex flex-col gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Card key={i} className="h-26" />
          ))}
        </div>
      </PageBody>
    </>
  );
}

const EMPTY: Record<ApprovalTab, string> = {
  pending: "אין בקשות שממתינות לאישור.",
  approved: "עוד לא אושרו בקשות היום.",
  rejected: "אין בקשות שנדחו.",
};

const ERRORS: Record<string, string> = {
  forbidden: "אין לך הרשאה לאשר או לדחות.",
  already_decided: "מישהו כבר החליט על הבקשה הזו.",
  not_found: "הבקשה לא נמצאה.",
};

type Lists = Pick<ApprovalsData, "pending" | "approvedToday" | "rejected">;

function listOf(data: Lists, tab: ApprovalTab): ApprovalItemData[] {
  if (tab === "approved") return data.approvedToday;
  if (tab === "rejected") return data.rejected;
  return data.pending;
}

export function Approvals({ data }: { data: ApprovalsData }) {
  const queryClient = useQueryClient();
  const noteId = useId();
  const [tab, setTab] = useState<ApprovalTab>("pending");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationKey: decisionMutationKey,
    mutationFn: postDecision,
    onMutate: async ({ id, decision }) => {
      setError(null);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: approvalsQueryKey }),
        queryClient.cancelQueries({ queryKey: sidebarQueryKey }),
      ]);
      const previous =
        queryClient.getQueryData<ApprovalsData>(approvalsQueryKey);
      if (previous) {
        const item = previous.pending.find((a) => a.id === id);
        const decided = item
          ? [{ ...item, status: decision, decidedAtMs: previous.nowMs }]
          : [];
        queryClient.setQueryData<ApprovalsData>(approvalsQueryKey, {
          ...previous,
          pending: previous.pending.filter((a) => a.id !== id),
          approvedToday:
            decision === "approved"
              ? [...decided, ...previous.approvedToday]
              : previous.approvedToday,
          rejected:
            decision === "rejected"
              ? [...decided, ...previous.rejected]
              : previous.rejected,
        });
      }
      return { item: previous?.pending.find((a) => a.id === id) };
    },
    onSuccess: (approval) => {
      queryClient.setQueryData<ApprovalsData>(approvalsQueryKey, (old) =>
        old
          ? {
              ...old,
              approvedToday: old.approvedToday.map((a) =>
                a.id === approval.id ? approval : a,
              ),
              rejected: old.rejected.map((a) =>
                a.id === approval.id ? approval : a,
              ),
            }
          : old,
      );
      setNote("");
    },
    onError: (err, _vars, ctx) => {
      // Put back only this request: another decision may be on its way.
      const item = ctx?.item;
      if (item) {
        const others = (list: ApprovalItemData[]) =>
          list.filter((a) => a.id !== item.id);
        queryClient.setQueryData<ApprovalsData>(
          approvalsQueryKey,
          (old) =>
            old && {
              ...old,
              pending: [...others(old.pending), item].sort(
                (a, b) => b.createdAtMs - a.createdAtMs,
              ),
              approvedToday: others(old.approvedToday),
              rejected: others(old.rejected),
            },
        );
      }
      setError(ERRORS[err.message] ?? "לא הצלחנו לשמור את ההחלטה.");
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: approvalsQueryKey }),
        queryClient.invalidateQueries({ queryKey: sidebarQueryKey }),
      ]),
  });

  function decide(id: string, decision: Decision) {
    mutation.mutate({ id, decision, note });
  }

  const items = listOf(data, tab);
  const deciding = mutation.isPending ? mutation.variables?.id : undefined;

  return (
    <>
      <PageHeader
        breadcrumb={`${data.workspace.name} / אישורים`}
        title={TITLE}
      />
      <PageBody>
        <div
          role="group"
          aria-label="סינון בקשות"
          className="flex flex-wrap gap-2"
        >
          {APPROVAL_TABS.map((t) => {
            const on = t.id === tab;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => setTab(t.id)}
                className={cn(
                  badgeVariants({ variant: on ? "ink" : "default" }),
                  "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
                )}
              >
                {t.label} · {listOf(data, t.id).length}
              </button>
            );
          })}
        </div>

        {error ? (
          <Card role="alert" className="p-4 text-body text-danger">
            {error}
          </Card>
        ) : null}

        {items.length === 0 ? (
          <p className="text-small text-muted">{EMPTY[tab]}</p>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="בקשות">
            {items.map((a) => (
              <li key={a.id}>
                <ApprovalItem
                  aria-label={approvalTitle(a)}
                  taskLine={approvalTaskLine(a)}
                  title={approvalTitle(a)}
                  details={
                    a.note && a.status !== "pending"
                      ? `הערה: ${a.note}`
                      : a.details
                  }
                  agentName={a.agentName}
                  cost={`$${a.costUsd}`}
                  time={formatAgo(a.decidedAtMs ?? a.createdAtMs, data.nowMs)}
                  actions={
                    <>
                      <Link
                        href={`/tasks/${a.taskNumber}`}
                        className={buttonVariants()}
                      >
                        צפייה
                      </Link>
                      {a.status === "pending" && data.canDecide ? (
                        <>
                          <Button
                            className="text-danger"
                            disabled={deciding === a.id}
                            onClick={() => decide(a.id, "rejected")}
                          >
                            דחייה
                          </Button>
                          <Button
                            variant="ink"
                            disabled={deciding === a.id}
                            onClick={() => decide(a.id, "approved")}
                          >
                            <Check aria-hidden strokeWidth={1.5} />
                            אישור
                          </Button>
                        </>
                      ) : null}
                      {a.status !== "pending" ? (
                        <Badge className="self-center">{decisionLine(a)}</Badge>
                      ) : null}
                    </>
                  }
                />
              </li>
            ))}
          </ul>
        )}

        {tab === "pending" && data.canDecide ? (
          <Card className="flex flex-col gap-2 p-4">
            <Label htmlFor={noteId} className="mb-0">
              הערה לסוכן (נשלחת עם האישור או הדחייה)
            </Label>
            <Textarea
              id={noteId}
              value={note}
              maxLength={NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
              placeholder="למשל: תקצר את הכותרת ותשלח שוב"
            />
          </Card>
        ) : null}
      </PageBody>
    </>
  );
}
