// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentsView } from "@/components/agents/agents-view";
import type { AgentRow, AgentsData } from "@/db/agents";
import { agentsQueryKey } from "@/lib/agents/query";
import { agentStatusChip, templateLabel } from "@/lib/agents/templates";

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

afterEach(cleanup);

const agent = (a: Partial<AgentRow> & Pick<AgentRow, "id" | "name">) =>
  ({
    taskNumber: 142,
    template: "research",
    model: "Claude Sonnet",
    status: "running",
    costUsd: "0.84",
    createdBy: "ליאור",
    ...a,
  }) satisfies AgentRow;

const data: AgentsData = {
  workspace: { name: "SOLID", monthlyBudgetUsd: 500 },
  templateUses: { research: 14, content: 22, code: 6, decompose: 9 },
  agents: [
    agent({ id: "a1", name: "סוכן מחקר" }),
    agent({
      id: "a2",
      name: "סוכן תוכן",
      taskNumber: 147,
      template: "content",
      status: "awaiting_approval",
      costUsd: "1.92",
      createdBy: "דנה",
    }),
    agent({
      id: "a3",
      name: "סוכן מחקר",
      taskNumber: 139,
      model: "Gemini",
      status: "done",
      costUsd: "0.66",
    }),
  ],
  monthCostUsd: 184.2,
};

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(agentsQueryKey, data);
  render(
    <QueryClientProvider client={client}>
      <AgentsView />
    </QueryClientProvider>,
  );
}

const bodyRows = () =>
  within(screen.getByRole("table", { name: "סוכנים" }))
    .getAllByRole("row")
    .slice(1);

describe("AgentsView", () => {
  it("renders the template cards, the table and the month's cost", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "סוכנים" }),
    ).toBeTruthy();
    expect(screen.getByText("SOLID / סוכנים")).toBeTruthy();

    const cards = within(
      screen.getByRole("group", { name: "סינון לפי תבנית" }),
    ).getAllByRole("button");
    expect(cards.map((c) => c.textContent)).toEqual([
      "AIמחקרweb_search, search_docs, save_artifactשימושים: 14",
      "AIכתיבת תוכןsave_artifact, post_commentשימושים: 22",
      "AIקודmcp_call (GitHub), request_approvalשימושים: 6",
      "AIפירוק משימהcreate_subtask, spawn_agentשימושים: 9",
    ]);

    const headers = within(screen.getByRole("table", { name: "סוכנים" }))
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(headers).toEqual([
      "סוכן",
      "משימה",
      "תבנית",
      "מודל",
      "סטטוס",
      "עלות",
      "נוצר ע״י",
    ]);

    const [first, second] = bodyRows();
    expect(
      within(first!)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual([
      "AIסוכן מחקר",
      "#142",
      "מחקר",
      "Claude Sonnet",
      "רץ",
      "$0.84",
      "ליאור",
    ]);
    expect(within(first!).getByRole("link").getAttribute("href")).toBe(
      "/tasks/142",
    );
    expect(within(first!).getByText("רץ").getAttribute("data-variant")).toBe(
      "ai",
    );
    expect(
      within(second!).getByText("ממתין לאישור").getAttribute("data-variant"),
    ).toBe("ink");

    expect(screen.getByText("סה״כ עלות AI החודש")).toBeTruthy();
    expect(screen.getByText(/\$184\.20/)).toBeTruthy();
    expect(screen.getByText("מתוך $500")).toBeTruthy();
  });

  it("filters the table by template and clears it", () => {
    renderView();
    const content = screen.getByRole("button", { name: /כתיבת תוכן/ });
    fireEvent.click(content);
    expect(content.getAttribute("aria-pressed")).toBe("true");
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0]!.textContent).toContain("#147");

    fireEvent.click(screen.getByRole("button", { name: /^קוד/ }));
    expect(bodyRows()[0]!.textContent).toBe("אין סוכנים מהתבנית הזו.");

    fireEvent.click(screen.getByRole("button", { name: /^קוד/ }));
    expect(bodyRows()).toHaveLength(3);
  });
});

describe("agent labels", () => {
  it("maps statuses to chips and templates to names", () => {
    expect(agentStatusChip("running")).toEqual({ label: "רץ", variant: "ai" });
    expect(agentStatusChip("awaiting_approval").variant).toBe("ink");
    expect(agentStatusChip("done")).toEqual({
      label: "הושלם",
      variant: "default",
    });
    expect(templateLabel("decompose")).toBe("פירוק משימה");
  });
});
