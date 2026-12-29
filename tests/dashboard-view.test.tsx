// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { StatCard } from "@/components/ui/stat-card";
import type { DashboardData } from "@/db/dashboard";
import { dashboardQueryKey } from "@/lib/dashboard/query";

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

const HOUR = 3_600_000;
const nowMs = Date.parse("2026-12-21T12:00:00Z");

/** The seeded SOLID workspace as ליאור sees it (see tests/db/dashboard.test.ts). */
const data: DashboardData = {
  user: { displayName: "ליאור" },
  workspace: { name: "SOLID", monthlyBudgetUsd: 500 },
  nowMs,
  today: "2026-12-21",
  myTasks: [
    {
      number: 138,
      title: "לסגור הצעת מחיר ללקוח",
      status: "in_progress",
      dueDate: "2026-12-21",
      assigneeKind: "human",
      assigneeName: "ליאור",
      agentStatus: null,
    },
    {
      number: 142,
      title: "מחקר מתחרים בשוק",
      status: "in_progress",
      dueDate: "2026-12-22",
      assigneeKind: "agent",
      assigneeName: "סוכן מחקר",
      agentStatus: "running",
    },
    {
      number: 150,
      title: "שיחת היכרות עם ספק",
      status: "todo",
      dueDate: "2026-12-25",
      assigneeKind: "human",
      assigneeName: "ליאור",
      agentStatus: null,
    },
    {
      number: 155,
      title: "סיכום פגישת צוות",
      status: "todo",
      dueDate: null,
      assigneeKind: "agent",
      assigneeName: "סוכן סיכום",
      agentStatus: "idle",
    },
    {
      number: 160,
      title: "משימה חמישית",
      status: "todo",
      dueDate: null,
      assigneeKind: null,
      assigneeName: null,
      agentStatus: null,
    },
  ],
  myTasksDueToday: 1,
  activeAgents: 5,
  runningAgents: 2,
  pendingApprovals: [
    {
      id: "p1",
      kind: "complete_task",
      summary: "מבקש לסמן את המשימה כהושלמה",
      agentName: "סוכן תוכן",
      taskNumber: 147,
      taskTitle: "כתיבת דף נחיתה",
      costUsd: "1.92",
      createdAtMs: nowMs - HOUR,
    },
    {
      id: "p2",
      kind: "spawn_subagents",
      summary: "מבקש ליצור 3 סוכני משנה",
      agentName: "סוכן מחקר",
      taskNumber: 142,
      taskTitle: "מחקר מתחרים בשוק",
      costUsd: "0.40",
      createdAtMs: nowMs - 2 * HOUR,
    },
  ],
  monthCostUsd: 184,
  activity: [
    {
      id: "a1",
      kind: "artifact_saved",
      atMs: nowMs - 4 * 60_000,
      actorKind: "agent",
      actorName: "סוכן מחקר",
      taskNumber: 142,
      artifactName: "competitors.md",
      approvalKind: null,
      decision: null,
    },
    {
      id: "a2",
      kind: "approval_decided",
      atMs: nowMs - 20 * 60_000,
      actorKind: "human",
      actorName: "דנה",
      taskNumber: 139,
      artifactName: null,
      approvalKind: "complete_task",
      decision: "approved",
    },
  ],
};

function renderDashboard(initial?: DashboardData) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  if (initial) client.setQueryData(dashboardQueryKey, initial);
  return render(
    <QueryClientProvider client={client}>
      <div dir="rtl">
        <DashboardView />
      </div>
    </QueryClientProvider>,
  );
}

function statCard(label: string) {
  const el = screen
    .getAllByText(label)
    .map((e) => e.closest("[data-slot=stat-card]"))
    .find(Boolean);
  if (!(el instanceof HTMLElement)) throw new Error(`no stat card ${label}`);
  return el;
}

describe("DashboardView", () => {
  it("greets the user in the workspace", () => {
    renderDashboard(data);
    expect(
      screen.getByRole("heading", { level: 1, name: "בוקר טוב, ליאור" }),
    ).toBeTruthy();
    expect(screen.getByText("SOLID / דשבורד")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "משימה חדשה" }).className,
    ).toContain("bg-ink");
  });

  it("fills the 4 stat cards from the data", () => {
    renderDashboard(data);
    const tasks = statCard("המשימות שלי");
    expect(within(tasks).getByText("5")).toBeTruthy();
    expect(within(tasks).getByText("1 להיום")).toBeTruthy();

    const agents = statCard("סוכנים פעילים");
    expect(within(agents).getByText("5")).toBeTruthy();
    expect(within(agents).getByText("2 רצים עכשיו")).toBeTruthy();

    const approvals = statCard("ממתינים לאישור");
    expect(approvals.dataset.tone).toBe("ink");
    expect(within(approvals).getByText("2")).toBeTruthy();
    expect(within(approvals).getByText("הישן: לפני שעתיים")).toBeTruthy();

    const cost = statCard("עלות AI החודש");
    expect(within(cost).getByText("$184")).toBeTruthy();
    expect(within(cost).getByText("מתוך תקציב $500")).toBeTruthy();
    expect(
      within(cost).getByRole("progressbar").getAttribute("aria-valuenow"),
    ).toBe("37");
  });

  it("lists my first 4 tasks with assignee, chip and due date", () => {
    renderDashboard(data);
    const section = screen.getByRole("region", { name: "המשימות שלי" });
    const rows = within(section).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/#138.*לסגור הצעת מחיר ללקוח.*בעבודה.*היום/),
      expect.stringMatching(/#142.*מחקר מתחרים בשוק.*AI.*סוכן רץ.*מחר/),
      expect.stringMatching(/#150.*שיחת היכרות עם ספק.*לביצוע.*25\.12/),
      expect.stringMatching(/#155.*סיכום פגישת צוות.*לביצוע/),
    ]);
    expect(within(rows[0]).getByRole("link").getAttribute("href")).toBe(
      "/tasks/138",
    );
    expect(
      within(rows[1]).getByText("סוכן רץ").getAttribute("data-variant"),
    ).toBe("ai");
    expect(within(rows[0]).getByRole("img", { name: "ליאור" })).toBeTruthy();
    expect(
      within(section).getByRole("link", { name: "הכול" }).getAttribute("href"),
    ).toMatch(/^\/projects\/.+\/list$/);
  });

  it("lists pending approvals with their cost", () => {
    renderDashboard(data);
    const section = screen.getByRole("region", { name: "ממתינים לאישור שלך" });
    const rows = within(section).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "AIסוכן תוכןמבקש לסגור את #147: כתיבת דף נחיתה$1.92",
      "AIסוכן מחקרמבקש ליצור 3 סוכני משנה ב-#142$0.40",
    ]);
    expect(
      within(section)
        .getByRole("link", { name: "לתור האישורים" })
        .getAttribute("href"),
    ).toBe("/approvals");
  });

  it("shows recent activity of people and agents", () => {
    renderDashboard(data);
    const section = screen.getByRole("region", { name: "פעילות אחרונה" });
    const rows = within(section).getAllByRole("listitem");
    expect(rows[0].textContent).toBe(
      "AIסוכן מחקר שמר תוצר: competitors.mdלפני 4 דק׳",
    );
    expect(rows[1].textContent).toBe(
      "דדנה אישר/ה את #139 וסגר/ה אותהלפני 20 דק׳",
    );
  });

  it("shows empty states", () => {
    renderDashboard({
      ...data,
      myTasks: [],
      myTasksDueToday: 0,
      pendingApprovals: [],
      activity: [],
    });
    expect(screen.getByText("אין משימות פתוחות.")).toBeTruthy();
    expect(screen.getByText("אין בקשות שממתינות לך.")).toBeTruthy();
    expect(screen.getByText("אין בקשות פתוחות")).toBeTruthy();
    expect(screen.getByText("עוד אין פעילות.")).toBeTruthy();
  });

  it("fetches /api/dashboard when nothing was prefetched", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json(data));
    renderDashboard();
    expect(
      await screen.findByRole("heading", { name: "בוקר טוב, ליאור" }),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/dashboard", {
      cache: "no-store",
    });
    fetchMock.mockRestore();
  });

  it("offers a retry when loading fails", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 500 }));
    renderDashboard();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "נסה שוב" })).toBeTruthy();
    fetchMock.mockRestore();
  });
});

describe("StatCard", () => {
  it("default: card border, muted label, big number", () => {
    render(<StatCard label="המשימות שלי" value={12} hint="4 להיום" />);
    const card = statCard("המשימות שלי");
    expect(card.className).toContain("border-line");
    expect(card.className).toContain("rounded-md");
    expect(card.className).toContain("p-4");
    expect(screen.getByText("המשימות שלי").className).toContain("text-muted");
    expect(screen.getByText("12").className).toContain("font-extrabold");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("ink: the black card", () => {
    render(<StatCard tone="ink" label="ממתינים לאישור" value={3} />);
    const card = statCard("ממתינים לאישור");
    expect(card.className).toContain("bg-ink");
    expect(card.className).toContain("text-ground");
    expect(card.className).not.toMatch(/\bsignal\b/);
  });

  it("progress: a clamped bar", () => {
    render(<StatCard label="עלות" value="$1" progress={140} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "100",
    );
  });
});
