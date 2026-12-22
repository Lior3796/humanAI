"use client";

import "@xyflow/react/dist/base.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { Settings, Square } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { AgentTreeNode } from "@/components/ui/agent-tree-node";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AgentTreeData } from "@/db/agent-tree";
import {
  layoutTree,
  nodeSubtitle,
  statusChip,
  treeSummary,
  type PlacedNode,
} from "@/lib/agent-tree/format";
import {
  agentTreeQuery,
  agentTreeQueryKey,
  postStopTree,
} from "@/lib/agent-tree/query";

type AgentFlowNode = Node<{ agent: PlacedNode }, "agent">;

// React Flow's CSS is unlayered, so it wins over Tailwind utilities: the
// handles and edges are styled inline, with token variables.
const HIDDEN_HANDLE = { opacity: 0, border: 0, minWidth: 0, minHeight: 0 };
const EDGE_STYLE = { stroke: "var(--ink)", strokeWidth: 2 };

/** One agent on the canvas; links to its latest run. */
function AgentFlowNodeView({ data }: NodeProps<AgentFlowNode>) {
  const { agent } = data;
  const chip = statusChip(agent.status);
  const card = (
    <AgentTreeNode
      root={agent.depth === 0}
      name={agent.name}
      subtitle={nodeSubtitle(agent)}
      costUsd={agent.costUsd}
      chip={chip.label}
      chipAi={chip.ai}
    />
  );
  return (
    <div dir="rtl">
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={false}
        style={HIDDEN_HANDLE}
      />
      {agent.runId ? (
        <Link
          href={`/runs/${agent.runId}`}
          aria-label={`${agent.name}: פתיחת הריצה`}
          className="block rounded-md text-inherit no-underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {card}
        </Link>
      ) : (
        card
      )}
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        style={HIDDEN_HANDLE}
      />
    </div>
  );
}

const nodeTypes = { agent: AgentFlowNodeView };

/** Canvas padding: 40px top and bottom (design). */
const CANVAS_PAD_Y = 40;

/** Screen 10: the agent tree of a task, from design/screens/10-agent-tree.html. */
export function AgentTreeView({ taskNumber }: { taskNumber: number }) {
  const { data, isPending, isError, refetch } = useQuery(
    agentTreeQuery(taskNumber),
  );
  const title = `עץ סוכנים · משימה #${taskNumber}`;

  if (isPending) return <AgentTreeSkeleton taskNumber={taskNumber} />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="סוכנים" title={title} />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את עץ הסוכנים.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <AgentTree data={data} />;
}

export function AgentTreeSkeleton({ taskNumber }: { taskNumber?: number }) {
  return (
    <>
      <PageHeader
        breadcrumb="סוכנים"
        title={
          taskNumber === undefined
            ? "עץ סוכנים"
            : `עץ סוכנים · משימה #${taskNumber}`
        }
      />
      <PageBody>
        <div aria-busy="true" className="h-100 rounded-lg bg-surface" />
      </PageBody>
    </>
  );
}

const STOP_ERRORS: Record<string, string> = {
  nothing_live: "אין ריצות פעילות לעצור.",
  forbidden: "אין לך הרשאה לעצור את הסוכנים.",
};

export function AgentTree({ data }: { data: AgentTreeData }) {
  const queryClient = useQueryClient();
  const [stopError, setStopError] = useState<string | null>(null);
  const stop = useMutation({
    mutationFn: () => postStopTree(data.task.number),
    onSuccess: () => setStopError(null),
    onError: (err) =>
      setStopError(STOP_ERRORS[err.message] ?? "לא הצלחנו לעצור את העץ."),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: agentTreeQueryKey(data.task.number),
      }),
  });

  const { nodes, edges, height } = useMemo(() => {
    const { placed, height } = layoutTree(data.nodes);
    const nodes: AgentFlowNode[] = placed.map((agent) => ({
      id: agent.id,
      type: "agent",
      position: { x: agent.x, y: agent.y },
      data: { agent },
      // React Flow turns pointer events off on nodes that can't be dragged or
      // selected; the node's link to its run must stay clickable.
      style: { pointerEvents: "all" },
      draggable: false,
      selectable: false,
      connectable: false,
    }));
    const edges: Edge[] = placed
      .filter((a) => a.parentId)
      .map((a) => ({
        id: `${a.parentId}->${a.id}`,
        source: a.parentId!,
        target: a.id,
        type: "step",
        style: EDGE_STYLE,
        selectable: false,
        focusable: false,
      }));
    return { nodes, edges, height };
  }, [data.nodes]);

  const live = data.liveRunIds.length > 0;

  return (
    <>
      <PageHeader
        breadcrumb={`סוכנים / ${data.task.title}`}
        title={`עץ סוכנים · משימה #${data.task.number}`}
        actions={
          <Button
            variant="ink"
            disabled={!live || stop.isPending}
            onClick={() => stop.mutate()}
          >
            <Square aria-hidden strokeWidth={1.5} />
            עצירת כל העץ
          </Button>
        }
      />
      <PageBody>
        <div className="flex flex-wrap gap-3 text-small text-muted">
          {treeSummary(data).map((part, i, all) => (
            <span key={part} className="contents">
              <span className={i === all.length - 1 ? "font-mono" : undefined}>
                {part}
              </span>
              {i < all.length - 1 ? <span aria-hidden>·</span> : null}
            </span>
          ))}
        </div>
        {stopError ? (
          <p role="alert" className="text-small text-danger">
            {stopError}
          </p>
        ) : null}

        <section
          aria-label="עץ הסוכנים"
          dir="ltr"
          className="rounded-lg bg-surface px-6"
          style={{ height: height + CANVAS_PAD_Y * 2 }}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0, maxZoom: 1, minZoom: 0.4 }}
            minZoom={0.4}
            maxZoom={1}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            panOnDrag={false}
            zoomOnScroll={false}
            zoomOnPinch={false}
            zoomOnDoubleClick={false}
            preventScrolling={false}
          />
        </section>

        <Card className="flex items-center gap-2.5 px-4 py-3.5 text-body">
          <Settings aria-hidden size={18} strokeWidth={1.5} />
          <span>
            כל סוכן משנה מקבל רק חלק מההרשאות והתקציב של ההורה. עצירה של צומת
            עוצרת את כל מה שמתחתיו.
          </span>
        </Card>
      </PageBody>
    </>
  );
}
