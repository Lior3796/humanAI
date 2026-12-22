import { describe, expect, it } from "vitest";
import type { AgentTreeData, AgentTreeNode } from "@/db/agent-tree";
import {
  layoutTree,
  LEVEL_GAP,
  NODE_GAP_X,
  NODE_HEIGHT,
  NODE_WIDTH,
  nodeSubtitle,
  ONLY_CHILD_GAP,
  statusChip,
  treeSummary,
} from "@/lib/agent-tree/format";

const node = (
  id: string,
  parentId: string | null,
  depth: number,
  extra: Partial<AgentTreeNode> = {},
): AgentTreeNode => ({
  id,
  parentId,
  name: id,
  depth,
  status: "running",
  tools: [],
  createdByName: "ליאור",
  costUsd: "0.00",
  runId: `run-${id}`,
  ...extra,
});

/** The #142 tree from the design: root, 3 children, a grandchild under the 2nd. */
const tree = [
  node("root", null, 0),
  node("a", "root", 1),
  node("b", "root", 1),
  node("c", "root", 1),
  node("b1", "b", 2),
];

describe("layoutTree", () => {
  it("centres the parent and places children right to left", () => {
    const { placed, width, height } = layoutTree(tree);
    const at = Object.fromEntries(placed.map((p) => [p.id, p]));

    expect(width).toBe(3 * NODE_WIDTH + 2 * NODE_GAP_X); // 768
    expect(at.root).toMatchObject({ x: (width - NODE_WIDTH) / 2, y: 0 });
    // First child on the right (RTL), last on the left.
    expect(at.a!.x).toBe(2 * (NODE_WIDTH + NODE_GAP_X));
    expect(at.b!.x).toBe(NODE_WIDTH + NODE_GAP_X);
    expect(at.c!.x).toBe(0);
    expect(at.a!.y).toBe(NODE_HEIGHT + LEVEL_GAP);
    // An only child hangs straight under its parent with a short line.
    expect(at.b1).toMatchObject({
      x: at.b!.x,
      y: at.b!.y + NODE_HEIGHT + ONLY_CHILD_GAP,
    });
    expect(height).toBe(at.b1!.y + NODE_HEIGHT);
  });

  it("handles a lone agent and an empty list", () => {
    expect(layoutTree([node("root", null, 0)])).toMatchObject({
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
    expect(layoutTree([])).toEqual({ placed: [], width: 0, height: 0 });
  });
});

describe("labels", () => {
  it("matches the design's copy", () => {
    expect(nodeSubtitle(tree[0]!)).toBe("סוכן ראשי · נוצר ע״י ליאור");
    expect(
      nodeSubtitle(
        node("x", "root", 1, { tools: ["web_search", "spawn_agent"] }),
      ),
    ).toBe("עומק 1 · web_search");
    expect(nodeSubtitle(node("y", "root", 2))).toBe("עומק 2");
    expect(statusChip("running")).toEqual({ label: "רץ", ai: true });
    expect(statusChip("done")).toEqual({ label: "הושלם", ai: false });
    expect(statusChip("stopped")).toEqual({ label: "נעצר", ai: false });
  });

  it("summarises depth, sub-agents and cost", () => {
    const data: AgentTreeData = {
      task: { id: "t", number: 142, title: "מחקר מתחרים בשוק" },
      depth: 2,
      maxDepth: 3,
      costUsd: "0.84",
      budgetUsd: "3.00",
      liveRunIds: [],
      nodes: tree,
    };
    expect(treeSummary(data)).toEqual([
      "עומק 2 מתוך 3 מותרים",
      "4 סוכנים",
      "$0.84 מתוך $3.00",
    ]);
  });
});
