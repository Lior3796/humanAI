"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, Td, Th } from "@/components/ui/data-table";
import type { AgentRow, AgentsData } from "@/db/agents";
import {
  AGENT_TEMPLATES,
  agentStatusChip,
  templateLabel,
  type AgentTemplate,
} from "@/lib/agents/templates";
import { agentsQuery } from "@/lib/agents/query";
import { formatUsd } from "@/lib/dashboard/format";
import { cn } from "@/lib/utils";

/** The template cards on screen 12 ("ריק" has none). */
const TEMPLATE_CARDS = AGENT_TEMPLATES.filter((t) => t.id !== "blank");

/** Screen 12: agents management, from design/screens/12-agents.html. */
export function AgentsView() {
  const { data, isPending, isError, refetch } = useQuery(agentsQuery);

  if (isPending) return <AgentsSkeleton />;
  if (isError) {
    return (
      <>
        <AgentsHeader breadcrumb="סוכנים" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את הסוכנים.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <Agents data={data} />;
}

function AgentsHeader({ breadcrumb }: { breadcrumb: string }) {
  return (
    <PageHeader
      breadcrumb={breadcrumb}
      title="סוכנים"
      actions={
        // Custom templates are not built yet (see the PR for #17).
        <Button disabled title="בקרוב">
          <Plus aria-hidden strokeWidth={1.5} />
          תבנית חדשה
        </Button>
      }
    />
  );
}

/** The top bar and empty cards, while the data loads. */
export function AgentsSkeleton() {
  return (
    <>
      <AgentsHeader breadcrumb="סוכנים" />
      <PageBody>
        <div aria-busy="true" className="grid grid-cols-4 gap-4">
          {TEMPLATE_CARDS.map((t) => (
            <Card key={t.id} className="h-27.5" />
          ))}
        </div>
      </PageBody>
    </>
  );
}

export function Agents({ data }: { data: AgentsData }) {
  const [template, setTemplate] = useState<AgentTemplate | null>(null);
  const rows = template
    ? data.agents.filter((a) => a.template === template)
    : data.agents;

  return (
    <>
      <AgentsHeader breadcrumb={`${data.workspace.name} / סוכנים`} />
      <PageBody>
        <div
          role="group"
          aria-label="סינון לפי תבנית"
          className="grid grid-cols-4 gap-4"
        >
          {TEMPLATE_CARDS.map((t) => {
            const on = template === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => setTemplate(on ? null : t.id)}
                className={cn(
                  "flex cursor-pointer flex-col gap-2 rounded-md border bg-surface-raised p-4 text-start text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2",
                  on ? "border-ink" : "border-line",
                )}
              >
                <span className="flex items-center gap-2">
                  <Avatar kind="agent" aria-hidden />
                  <b className="text-body">{t.label}</b>
                </span>
                <span className="text-small text-muted">
                  {t.tools.join(", ")}
                </span>
                <span className="text-label font-normal text-muted">
                  שימושים: {data.templateUses[t.id] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <DataTable tableClassName="min-w-205" label="סוכנים">
          <thead>
            <tr>
              <Th>סוכן</Th>
              <Th>משימה</Th>
              <Th>תבנית</Th>
              <Th>מודל</Th>
              <Th>סטטוס</Th>
              <Th>עלות</Th>
              <Th>נוצר ע״י</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <Td colSpan={7} className="text-small text-muted">
                  {template ? "אין סוכנים מהתבנית הזו." : "עוד אין סוכנים."}
                </Td>
              </tr>
            ) : (
              rows.map((agent) => (
                <AgentTableRow key={agent.id} agent={agent} />
              ))
            )}
          </tbody>
        </DataTable>

        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span className="text-body">סה״כ עלות AI החודש</span>
          <span className="font-mono text-h2 font-medium">
            ${data.monthCostUsd.toFixed(2)}{" "}
            <span className="text-small text-muted">
              מתוך {formatUsd(data.workspace.monthlyBudgetUsd)}
            </span>
          </span>
        </Card>
      </PageBody>
    </>
  );
}

function AgentTableRow({ agent }: { agent: AgentRow }) {
  const chip = agentStatusChip(agent.status);
  return (
    <tr>
      <Td>
        <span className="inline-flex items-center gap-2">
          <Avatar kind="agent" aria-hidden />
          <b>{agent.name}</b>
        </span>
      </Td>
      <Td className="font-mono text-label font-normal text-muted">
        <Link
          href={`/tasks/${agent.taskNumber}`}
          className="text-muted no-underline hover:text-ink"
        >
          #{agent.taskNumber}
        </Link>
      </Td>
      <Td>{templateLabel(agent.template)}</Td>
      <Td>{agent.model}</Td>
      <Td>
        <Badge variant={chip.variant}>{chip.label}</Badge>
      </Td>
      <Td className="font-mono">${agent.costUsd}</Td>
      <Td>{agent.createdBy ?? "—"}</Td>
    </tr>
  );
}
