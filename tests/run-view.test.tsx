// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RunView } from "@/components/runs/run-view";
import type { RunViewData } from "@/db/run-view";
import { runQueryKey } from "@/lib/runs/query";
import { sidebarQueryKey } from "@/lib/sidebar/query";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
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
// No Supabase in unit tests: the realtime hook bails out.
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    throw new Error("not configured");
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  push.mockReset();
});

const RUN = "50000000-0000-4000-8000-000000000142";
const at = (hms: string) => Date.parse(`2026-12-21T${hms}Z`);

/** Run #3 as ליאור sees it (see tests/db/run-view.test.ts). */
const data: RunViewData = {
  run: {
    id: RUN,
    number: 3,
    status: "running",
    error: null,
    agentId: "agent-142",
    agentName: "סוכן מחקר",
    taskId: "task-142",
    taskNumber: 142,
    taskTitle: "מחקר מתחרים בשוק",
    costUsd: 0.84,
    inputTokens: 48210,
    outputTokens: 6904,
    budgetUsd: 3,
  },
  steps: [
    {
      id: "s1",
      seq: 1,
      kind: "thought",
      toolName: null,
      content: "מפרק את המשימה ל-3 תתי משימות לפי סוג המידע.",
      atMs: at("07:14:02"),
    },
    {
      id: "s2",
      seq: 2,
      kind: "tool",
      toolName: "create_subtask",
      content: 'create_subtask("איסוף רשימת מתחרים")',
      atMs: at("07:14:05"),
    },
  ],
  subagents: [
    { runId: "r1", agentName: "איסוף רשימה", status: "succeeded" },
    { runId: "r2", agentName: "השוואת מחירים", status: "running" },
  ],
  artifacts: [{ id: "a1", name: "competitors.md" }],
  pendingApprovalId: null,
  canControl: true,
};

/** fetch: GET of the run answers with `d`; anything else with `action`. */
function routedFetch(action: () => Response, d: RunViewData = data) {
  return vi.fn(async (url: string, init?: RequestInit) =>
    url === `/api/runs/${RUN}` && !init?.method
      ? new Response(JSON.stringify(d))
      : action(),
  );
}

function renderView(d: RunViewData = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(runQueryKey(RUN), d);
  render(
    <QueryClientProvider client={client}>
      <RunView runId={RUN} />
    </QueryClientProvider>,
  );
  return client;
}

describe("RunView", () => {
  it("renders the header, log, usage, sub-agents and artifacts", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "ריצה #3 · סוכן מחקר" }),
    ).toBeTruthy();
    expect(screen.getByText("משימה #142 / מחקר מתחרים בשוק")).toBeTruthy();

    const log = screen.getByRole("list", { name: "צעדי הריצה" });
    expect(log.closest("[data-slot=run-log]")).toBeTruthy();
    const rows = within(log).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "09:14:02thoughtמפרק את המשימה ל-3 תתי משימות לפי סוג המידע.",
      '09:14:05toolcreate_subtask("איסוף רשימת מתחרים")',
    ]);
    expect(screen.getByText("2 צעדים · מתעדכן בזמן אמת")).toBeTruthy();

    const usage = screen.getByRole("region", { name: "עלות ושימוש" });
    expect(within(usage).getByText("$0.84")).toBeTruthy();
    expect(within(usage).getByText("48,210")).toBeTruthy();
    expect(within(usage).getByText("6,904")).toBeTruthy();
    expect(within(usage).getByText("$3.00")).toBeTruthy();
    expect(
      within(usage).getByRole("progressbar").getAttribute("aria-valuenow"),
    ).toBe("28");

    const subs = screen.getByRole("region", { name: "סוכני משנה" });
    expect(within(subs).getByText("הושלם")).toBeTruthy();
    expect(within(subs).getByText("רץ").getAttribute("data-variant")).toBe(
      "ai",
    );
    expect(
      within(subs)
        .getByRole("link", { name: /לעץ המלא/ })
        .getAttribute("href"),
    ).toBe("/tasks/142/agents");
    expect(screen.getByText("competitors.md")).toBeTruthy();
  });

  it("stops a live run; rerun waits for the run to end", async () => {
    const fetchMock = routedFetch(
      () => new Response(JSON.stringify({ stopped: true })),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderView();
    expect(
      (screen.getByRole("button", { name: "הרצה מחדש" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "עצירה" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/runs/${RUN}/stop`,
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("continues a run that waits for approval", async () => {
    const fetchMock = routedFetch(
      () => new Response(JSON.stringify({ approval: { id: "ap-1" } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderView({
      ...data,
      run: { ...data.run, status: "awaiting_approval" },
      pendingApprovalId: "ap-1",
    });
    fireEvent.click(screen.getByRole("button", { name: "המשך" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/approvals/ap-1",
        expect.objectContaining({
          body: JSON.stringify({ decision: "approved" }),
        }),
      ),
    );
  });

  it("reruns a finished run and opens the new run", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ runId: "new-run", runNumber: 4 }), {
            status: 201,
          }),
      ),
    );
    renderView({ ...data, run: { ...data.run, status: "succeeded" } });
    expect(
      (screen.getByRole("button", { name: "עצירה" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "הרצה מחדש" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/runs/new-run"));
  });

  it("shows why an action failed", async () => {
    vi.stubGlobal(
      "fetch",
      routedFetch(
        () =>
          new Response(JSON.stringify({ error: "not_live" }), { status: 409 }),
      ),
    );
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "עצירה" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("הריצה כבר לא פעילה."),
    );
  });

  it("viewers cannot control the run", () => {
    renderView({ ...data, canControl: false });
    for (const name of ["עצירה", "הרצה מחדש"]) {
      expect(
        (screen.getByRole("button", { name }) as HTMLButtonElement).disabled,
      ).toBe(true);
    }
  });

  it("marks the sidebar out of date when the run asks for approval", async () => {
    const client = renderView();
    client.setQueryData(sidebarQueryKey, {
      workspaceName: "SOLID",
      activeAgents: [],
      userName: "ליאור",
      pendingApprovals: 0,
    });
    const invalidated = () =>
      client.getQueryState(sidebarQueryKey)?.isInvalidated;
    expect(invalidated()).toBe(false);
    client.setQueryData(runQueryKey(RUN), {
      ...data,
      run: { ...data.run, status: "awaiting_approval" },
      pendingApprovalId: "ap-1",
    });
    await waitFor(() => expect(invalidated()).toBe(true));
  });
});
