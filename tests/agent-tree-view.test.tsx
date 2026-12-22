// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AgentTreeView } from "@/components/agent-tree/agent-tree-view";
import { AgentTreeNode as AgentTreeNodeCard } from "@/components/ui/agent-tree-node";
import type { AgentTreeData, AgentTreeNode } from "@/db/agent-tree";
import { agentTreeQueryKey } from "@/lib/agent-tree/query";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: { href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children as React.ReactNode}
    </a>
  ),
}));

beforeAll(() => {
  // React Flow measures its container and nodes.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  globalThis.DOMMatrixReadOnly ??= class {
    m22 = 1;
  } as unknown as typeof DOMMatrixReadOnly;
  // jsdom has no layout; React Flow only renders nodes in a sized viewport.
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: { configurable: true, get: () => 1000 },
    offsetHeight: { configurable: true, get: () => 600 },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const node = (
  id: string,
  parentId: string | null,
  depth: number,
  name: string,
  extra: Partial<AgentTreeNode> = {},
): AgentTreeNode => ({
  id,
  parentId,
  name,
  depth,
  status: "running",
  tools: ["web_search"],
  createdByName: "ליאור",
  costUsd: "0.10",
  runId: `run-${id}`,
  ...extra,
});

const data: AgentTreeData = {
  task: { id: "t142", number: 142, title: "מחקר מתחרים בשוק" },
  depth: 1,
  maxDepth: 3,
  costUsd: "0.50",
  budgetUsd: "3.00",
  liveRunIds: ["run-root"],
  nodes: [
    node("root", null, 0, "סוכן מחקר", { costUsd: "0.38" }),
    node("a", "root", 1, "איסוף רשימה", { status: "done", costUsd: "0.12" }),
  ],
};

function renderView(d: AgentTreeData = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(agentTreeQueryKey(142), d);
  render(
    <QueryClientProvider client={client}>
      <AgentTreeView taskNumber={142} />
    </QueryClientProvider>,
  );
}

describe("AgentTreeView", () => {
  it("renders the header, the summary and a node per agent", async () => {
    renderView();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "עץ סוכנים · משימה #142",
      }),
    ).toBeTruthy();
    expect(screen.getByText("סוכנים / מחקר מתחרים בשוק")).toBeTruthy();
    expect(screen.getByText("עומק 1 מתוך 3 מותרים")).toBeTruthy();
    expect(screen.getByText("1 סוכנים")).toBeTruthy();
    expect(screen.getByText("$0.50 מתוך $3.00")).toBeTruthy();

    // Clicking a node opens its run. jsdom never measures nodes, so React
    // Flow keeps them visibility:hidden; look them up in the DOM.
    const link = (label: string) =>
      document.querySelector<HTMLAnchorElement>(`a[aria-label="${label}"]`);
    await waitFor(() => expect(link("סוכן מחקר: פתיחת הריצה")).not.toBeNull());
    expect(link("סוכן מחקר: פתיחת הריצה")!.getAttribute("href")).toBe(
      "/runs/run-root",
    );
    const child = link("איסוף רשימה: פתיחת הריצה")!;
    expect(child.getAttribute("href")).toBe("/runs/run-a");
    expect(child.textContent).toContain("הושלם");
    expect(child.textContent).toContain("עומק 1 · web_search");
  });

  it("stops the whole tree", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/stop")
        ? new Response(JSON.stringify({ stopped: 1 }), { status: 200 })
        : new Response(JSON.stringify({ ...data, liveRunIds: [] }), {
            status: 200,
          }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "עצירת כל העץ" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/tasks/142/agents/stop", {
        method: "POST",
      }),
    );
  });

  it("disables stopping when nothing is live", () => {
    renderView({ ...data, liveRunIds: [] });
    expect(
      screen
        .getByRole("button", { name: "עצירת כל העץ" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
});

describe("AgentTreeNode", () => {
  it("is black for the main agent and lime-chipped while running", () => {
    render(
      <AgentTreeNodeCard
        root
        name="סוכן מחקר"
        subtitle="סוכן ראשי"
        costUsd="0.38"
        chip="רץ"
        chipAi
      />,
    );
    const card = document.querySelector("[data-slot=agent-tree-node]")!;
    expect(card.className).toContain("bg-ink");
    expect(card.textContent).toContain("$0.38");
    expect(
      card.querySelector("[data-slot=badge]")!.getAttribute("data-variant"),
    ).toBe("ai");
    // Agents are rounded squares.
    expect(
      card.querySelector("[data-slot=avatar]")!.getAttribute("data-kind"),
    ).toBe("agent");
  });
});
