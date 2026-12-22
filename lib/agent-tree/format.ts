import type { AgentTreeData, AgentTreeNode } from "@/db/agent-tree";

/** Node card size and gaps, from design/screens/10-agent-tree.html. */
export const NODE_WIDTH = 240;
/** 14 padding + 28 header + 8 + 18 + 8 + 16 + 14 padding. */
export const NODE_HEIGHT = 106;
/** Between sibling cards. */
export const NODE_GAP_X = 24;
/** Parent to children: 32 down, the 2px bar, 32 down. */
export const LEVEL_GAP = 66;
/** Parent to an only child: one 32px line. */
export const ONLY_CHILD_GAP = 32;

/** Tools the engine adds to every agent; not shown under the name. */
const INTERNAL_TOOLS = new Set(["spawn_agent", "request_approval"]);

export type StatusChip = { label: string; ai: boolean };

/** The chip on a node: lime while the agent works, grey otherwise. */
export function statusChip(status: AgentTreeNode["status"]): StatusChip {
  switch (status) {
    case "running":
      return { label: "רץ", ai: true };
    case "awaiting_approval":
      return { label: "ממתין לאישור", ai: true };
    case "idle":
      return { label: "מחכה להתחלה", ai: false };
    case "done":
      return { label: "הושלם", ai: false };
    case "stopped":
      return { label: "נעצר", ai: false };
    case "failed":
      return { label: "נכשל", ai: false };
  }
}

/** "סוכן ראשי · נוצר ע״י ליאור" or "עומק 1 · web_search". */
export function nodeSubtitle(node: AgentTreeNode): string {
  if (node.depth === 0) {
    return node.createdByName
      ? `סוכן ראשי · נוצר ע״י ${node.createdByName}`
      : "סוכן ראשי";
  }
  const tools = node.tools.filter((t) => !INTERNAL_TOOLS.has(t));
  return tools.length > 0
    ? `עומק ${node.depth} · ${tools.join(", ")}`
    : `עומק ${node.depth}`;
}

/** The line over the tree: depth, sub-agents and cost against budget. */
export function treeSummary(data: AgentTreeData): string[] {
  const subAgents = data.nodes.length - 1;
  return [
    `עומק ${data.depth} מתוך ${data.maxDepth} מותרים`,
    `${subAgents} סוכנים`,
    `$${data.costUsd} מתוך $${data.budgetUsd}`,
  ];
}

export type PlacedNode = AgentTreeNode & { x: number; y: number };

/**
 * A tidy top-down layout: each parent is centred over its children. In RTL
 * the first child is on the right, so children are placed right to left.
 * Returns the nodes with top-left positions and the total size.
 */
export function layoutTree(nodes: AgentTreeNode[]): {
  placed: PlacedNode[];
  width: number;
  height: number;
} {
  const children = new Map<string | null, AgentTreeNode[]>();
  for (const n of nodes) {
    const list = children.get(n.parentId) ?? [];
    list.push(n);
    children.set(n.parentId, list);
  }
  const root = nodes.find((n) => n.parentId === null);
  if (!root) return { placed: [], width: 0, height: 0 };

  const widths = new Map<string, number>();
  const subtreeWidth = (n: AgentTreeNode): number => {
    const kids = children.get(n.id) ?? [];
    const sum =
      kids.reduce((s, k) => s + subtreeWidth(k), 0) +
      NODE_GAP_X * Math.max(0, kids.length - 1);
    const w = Math.max(NODE_WIDTH, sum);
    widths.set(n.id, w);
    return w;
  };
  const totalWidth = subtreeWidth(root);

  const placed: PlacedNode[] = [];
  let height = 0;
  const place = (n: AgentTreeNode, left: number, y: number) => {
    const w = widths.get(n.id)!;
    placed.push({ ...n, x: left + (w - NODE_WIDTH) / 2, y });
    height = Math.max(height, y + NODE_HEIGHT);
    const kids = children.get(n.id) ?? [];
    const gap = kids.length > 1 ? LEVEL_GAP : ONLY_CHILD_GAP;
    // Right to left: the first child takes the right end of the parent's span.
    let right = left + w;
    for (const k of kids) {
      const kw = widths.get(k.id)!;
      place(k, right - kw, y + NODE_HEIGHT + gap);
      right -= kw + NODE_GAP_X;
    }
  };
  place(root, 0, 0);

  return { placed, width: totalWidth, height };
}
