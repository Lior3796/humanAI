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
import { TaskDetailView } from "@/components/tasks/task-detail-view";
import type { TaskDetail } from "@/db/task-detail";
import { taskQueryKey } from "@/lib/tasks/query";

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

// Realtime is exercised in the e2e test; here it does nothing.
vi.mock("@/lib/tasks/use-live-comments", () => ({
  useLiveComments: () => {},
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENT_ID = "40000000-0000-4000-8000-000000000142";
const LIOR = "00000000-0000-4000-8000-000000000001";

/** Seeded #142 as ליאור sees it (see tests/db/task-detail.test.ts). */
const data: TaskDetail = {
  today: "2026-12-21",
  canEdit: true,
  task: {
    id: "30000000-0000-4000-8000-000000000142",
    number: 142,
    title: "מחקר מתחרים בשוק",
    description:
      "למפות 5 מתחרים מרכזיים: מחיר, קהל יעד, פיצ׳רים ונקודות חולשה. תוצר: טבלת השוואה והמלצה קצרה.",
    status: "in_progress",
    priority: "high",
    dueDate: "2026-12-22",
    projectId: "p1",
    projectName: "שיווק Q1",
    assignee: { kind: "agent", id: AGENT_ID, name: "סוכן מחקר" },
  },
  peers: [
    {
      id: "30000000-0000-4000-8000-000000000138",
      number: 138,
      title: "לסגור הצעת מחיר ללקוח",
      status: "in_progress",
      assigneeKind: "human",
      assigneeName: "ליאור",
      chip: null,
      chipAi: false,
      costUsd: null,
      position: 1,
      mine: true,
    },
  ],
  agent: {
    id: AGENT_ID,
    name: "סוכן מחקר",
    model: "Claude",
    budgetUsd: 3,
    approvalPolicy: "before_finish",
    status: "running",
    subAgents: 3,
    steps: 14,
    costUsd: 0.84,
    runId: "run-3",
  },
  subtasks: [
    {
      number: 157,
      title: "איסוף רשימת מתחרים",
      status: "done",
      assigneeKind: "agent",
      assigneeName: "איסוף רשימה",
    },
    {
      number: 158,
      title: "השוואת מחירים",
      status: "in_progress",
      assigneeKind: "agent",
      assigneeName: "השוואת מחירים",
    },
  ],
  artifacts: [
    { id: "a1", name: "competitors.md" },
    { id: "a2", name: "pricing-table.csv" },
  ],
  comments: [
    {
      id: "c1",
      authorKind: "human",
      authorName: "ליאור",
      body: "תתמקד במתחרים ישראליים קודם.",
      time: "09:12",
    },
  ],
  assignees: [
    { kind: "human", id: LIOR, name: "ליאור" },
    { kind: "agent", id: AGENT_ID, name: "סוכן מחקר" },
  ],
};

function renderView(d: TaskDetail = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(taskQueryKey(142), d);
  render(
    <QueryClientProvider client={client}>
      <TaskDetailView number={142} />
    </QueryClientProvider>,
  );
  return client;
}

/**
 * A fetch that answers writes with OK and records the calls. The refetch
 * after a write never answers, so the view keeps its optimistic state.
 */
function okFetch() {
  const fn = vi.fn((_url: string, init?: RequestInit) =>
    init?.method
      ? Promise.resolve(new Response("{}", { status: 200 }))
      : new Promise<Response>(() => {}),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("TaskDetailView", () => {
  it("renders the drawer like screen 07", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "שיווק Q1" }),
    ).toBeTruthy();
    const drawer = screen.getByRole("article");
    expect(within(drawer).getByText("#142")).toBeTruthy();
    expect(
      within(drawer).getByRole("heading", {
        level: 2,
        name: "מחקר מתחרים בשוק",
      }),
    ).toBeTruthy();
    expect(
      (within(drawer).getByLabelText("סטטוס") as HTMLSelectElement).value,
    ).toBe("in_progress");
    expect(within(drawer).getByText("מחר")).toBeTruthy();

    const card = within(drawer).getByRole("region", { name: "סוכן מחקר" });
    expect(
      within(card).getByText(
        "Claude דרך OpenRouter · תקציב $3.00 · אישור לפני סיום",
      ),
    ).toBeTruthy();
    expect(within(card).getByText("$0.84 / $3.00")).toBeTruthy();
    expect(within(card).getByText("3 סוכני משנה · 14 צעדים")).toBeTruthy();
    expect(
      within(card).getByRole("progressbar").getAttribute("aria-valuenow"),
    ).toBe("28");
    expect(
      within(card)
        .getByRole("link", { name: /לצפייה בריצה/ })
        .getAttribute("href"),
    ).toBe("/runs/run-3");
    expect(
      within(card)
        .getByRole("link", { name: /עץ סוכנים/ })
        .getAttribute("href"),
    ).toBe("/tasks/142/agents");

    expect(within(drawer).getByText("1/2")).toBeTruthy();
    expect(within(drawer).getByText("competitors.md")).toBeTruthy();
    expect(
      within(drawer).getByText("תתמקד במתחרים ישראליים קודם."),
    ).toBeTruthy();
    expect(
      within(drawer).getByRole("link", { name: "סגירה" }).getAttribute("href"),
    ).toBe("/projects/p1/board");
  });

  it("saves a field and shows it at once", async () => {
    const fetchMock = okFetch();
    renderView();
    fireEvent.change(screen.getByLabelText("עדיפות"), {
      target: { value: "low" },
    });
    await waitFor(() =>
      expect((screen.getByLabelText("עדיפות") as HTMLSelectElement).value).toBe(
        "low",
      ),
    );
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/tasks/142",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ priority: "low" }),
        }),
      ),
    );
  });

  it("edits the title inline", async () => {
    const fetchMock = okFetch();
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "מחקר מתחרים בשוק" }));
    const input = screen.getByLabelText("כותרת המשימה");
    fireEvent.change(input, { target: { value: "כותרת חדשה" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(
      await screen.findByRole("heading", { level: 2, name: "כותרת חדשה" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/tasks/142",
        expect.objectContaining({
          body: JSON.stringify({ title: "כותרת חדשה" }),
        }),
      ),
    );
  });

  it("ticks a sub-task by its own number", async () => {
    const fetchMock = okFetch();
    renderView();
    fireEvent.click(screen.getByRole("checkbox", { name: /השוואת מחירים/ }));
    expect(await screen.findByText("2/2")).toBeTruthy();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/tasks/158",
        expect.objectContaining({ body: JSON.stringify({ status: "done" }) }),
      ),
    );
  });

  it("posts a comment and stops the agent", async () => {
    const fetchMock = okFetch();
    renderView();
    fireEvent.change(screen.getByLabelText("תגובה"), {
      target: { value: "  נא לסכם  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "שליחה" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/tasks/142/comments",
        expect.objectContaining({ body: JSON.stringify({ body: "נא לסכם" }) }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /עצירה/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/tasks/142/agent/stop",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("is read-only for viewers", () => {
    renderView({ ...data, canEdit: false });
    expect(screen.queryByLabelText("סטטוס")).toBeNull();
    expect(screen.queryByLabelText("תגובה")).toBeNull();
    expect(screen.queryByRole("button", { name: /עצירה/ })).toBeNull();
    expect(
      (
        screen.getByRole("checkbox", {
          name: /השוואת מחירים/,
        }) as HTMLInputElement
      ).disabled,
    ).toBe(true);
  });

  it("offers to add an agent when there is none", () => {
    renderView({ ...data, agent: null });
    expect(
      screen.getByRole("link", { name: /הוספת סוכן/ }).getAttribute("href"),
    ).toBe("/tasks/142/agent/new");
  });
});
