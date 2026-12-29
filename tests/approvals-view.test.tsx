// @vitest-environment jsdom
import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarContent } from "@/components/app-shell/sidebar-content";
import { ApprovalsView } from "@/components/approvals/approvals-view";
import type { ApprovalItemData, ApprovalsData } from "@/db/approvals";
import { approvalsQueryKey } from "@/lib/approvals/query";
import { sidebarQueryKey } from "@/lib/sidebar/query";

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

vi.mock("next/navigation", () => ({ usePathname: () => "/approvals" }));
vi.mock("@/app/auth/actions", () => ({ signOut: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HOUR = 3_600_000;
const nowMs = Date.parse("2026-12-21T12:00:00Z");

const pending = (
  p: Partial<ApprovalItemData> & { id: string },
): ApprovalItemData => ({
  kind: "complete_task",
  status: "pending",
  summary: "מבקש לסמן את המשימה כהושלמה",
  details: null,
  agentName: "סוכן תוכן",
  taskNumber: 147,
  taskTitle: "כתיבת דף נחיתה",
  costUsd: "1.92",
  createdAtMs: nowMs - HOUR,
  decidedAtMs: null,
  decidedByName: null,
  note: null,
  ...p,
});

/** The seeded SOLID queue (see tests/db/approvals.test.ts). */
const data: ApprovalsData = {
  workspace: { name: "SOLID" },
  nowMs,
  canDecide: true,
  pending: [
    pending({ id: "a147", details: "landing-page.md · 1,240 מילים" }),
    pending({
      id: "a142",
      kind: "spawn_subagents",
      summary: "מבקש ליצור 3 סוכני משנה",
      agentName: "סוכן מחקר",
      taskNumber: 142,
      taskTitle: "מחקר מתחרים בשוק",
      costUsd: "0.40",
      createdAtMs: nowMs - 2 * HOUR,
    }),
  ],
  approvedToday: [
    pending({
      id: "a139",
      status: "approved",
      taskNumber: 139,
      decidedAtMs: nowMs - 20 * 60_000,
      decidedByName: "דנה",
    }),
  ],
  rejected: [],
};

function renderView(d: ApprovalsData = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(approvalsQueryKey, d);
  render(
    <QueryClientProvider client={client}>
      <ApprovalsView />
    </QueryClientProvider>,
  );
  return client;
}

/** The queue next to the sidebar, whose own count is out of date (9). */
function renderWithSidebar() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(approvalsQueryKey, data);
  client.setQueryData(sidebarQueryKey, {
    workspaceName: "SOLID",
    activeAgents: [],
    userName: "ליאור",
    pendingApprovals: 9,
  });
  render(
    <QueryClientProvider client={client}>
      <SidebarContent />
      <ApprovalsView />
    </QueryClientProvider>,
  );
  return client;
}
/** [the sidebar badge, the "pending" tab]: they must always agree. */
const counts = () => [
  screen.getByRole("link", { name: /^אישורים/ }).textContent,
  screen.getByRole("button", { name: /^ממתינים/ }).textContent,
];
const both = (n: number) => [`אישורים${n || ""}`, `ממתינים · ${n}`];

describe("the sidebar badge on /approvals", () => {
  it("matches the queue, also after the queue refetches", async () => {
    const client = renderWithSidebar();
    expect(counts()).toEqual(both(2));
    client.setQueryData(approvalsQueryKey, {
      ...data,
      pending: [...data.pending, pending({ id: "new" })],
    });
    await waitFor(() => expect(counts()).toEqual(both(3)));
    // Kept for the next screen.
    expect(client.getQueryData(sidebarQueryKey)).toMatchObject({
      pendingApprovals: 3,
    });
  });

  it("an approve right after a full load keeps the queue on screen", async () => {
    // The POST never answers.
    const fetchMock = vi.fn<typeof fetch>(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient();
    client.setQueryData(sidebarQueryKey, {
      workspaceName: "SOLID",
      activeAgents: [],
      userName: "ליאור",
      pendingApprovals: 2,
    });
    // The page's data arrives after the sidebar, as in the streamed page.
    const server = new QueryClient();
    server.setQueryData(approvalsQueryKey, data);
    const state = dehydrate(server);
    const ui = (page?: React.ReactNode) => (
      <QueryClientProvider client={client}>
        <SidebarContent />
        {page}
      </QueryClientProvider>
    );
    const { rerender } = render(ui());
    expect(client.getQueryState(approvalsQueryKey)).toBeUndefined();
    rerender(
      ui(
        <HydrationBoundary state={state}>
          <ApprovalsView />
        </HydrationBoundary>,
      ),
    );
    expect(counts()[1]).toBe("ממתינים · 2");
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(
      within(screen.getByRole("article", { name: /סוכן תוכן/ })).getByRole(
        "button",
        { name: "אישור" },
      ),
    );
    await waitFor(() => expect(counts()).toEqual(both(1)));
    expect(screen.getByRole("article", { name: /סוכן מחקר/ })).toBeTruthy();
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual([
      "POST",
    ]);
  });

  it("two overlapping decisions: a failure adds back only its own", async () => {
    const posts: Record<string, (r: Response) => void> = {};
    const gets: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return new Promise<Response>((r) => (posts[url] = r));
        }
        gets.push(url);
        // The server after both answers: only #147 is still pending.
        return Promise.resolve(
          new Response(
            JSON.stringify(
              url === "/api/sidebar"
                ? { userName: "ליאור", pendingApprovals: 1 }
                : { ...data, pending: [data.pending[0]] },
            ),
          ),
        );
      }),
    );
    const client = renderWithSidebar();
    const click = (agent: RegExp, name: string) =>
      fireEvent.click(
        within(screen.getByRole("article", { name: agent })).getByRole(
          "button",
          { name },
        ),
      );

    click(/סוכן תוכן/, "דחייה");
    await waitFor(() => expect(counts()).toEqual(both(1)));
    click(/סוכן מחקר/, "אישור");
    await waitFor(() => expect(counts()).toEqual(both(0)));

    posts["/api/approvals/a147"]!(
      new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }),
    );
    await waitFor(() => expect(counts()).toEqual(both(1)));
    expect(screen.getByRole("article", { name: /סוכן תוכן/ })).toBeTruthy();

    // Nothing refetches the old rows while the other one is being saved.
    await client.invalidateQueries();
    expect(gets).toEqual([]);
    expect(counts()).toEqual(both(1));

    posts["/api/approvals/a142"]!(
      new Response(
        JSON.stringify({
          approval: { ...data.pending[1], status: "approved" },
        }),
      ),
    );
    await waitFor(() =>
      expect([...gets].sort()).toEqual(["/api/approvals", "/api/sidebar"]),
    );
    expect(counts()).toEqual(both(1));
  });
});

describe("ApprovalsView", () => {
  it("lists pending requests with cost, age and actions", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "תור אישורים" }),
    ).toBeTruthy();
    expect(screen.getByText("SOLID / אישורים")).toBeTruthy();
    expect(
      within(screen.getByRole("group", { name: "סינון בקשות" }))
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["ממתינים · 2", "אושרו היום · 1", "נדחו · 0"]);

    const item = screen.getByRole("article", {
      name: "סוכן תוכן: מבקש לסמן את המשימה כהושלמה",
    });
    expect(within(item).getByText("#147 · כתיבת דף נחיתה")).toBeTruthy();
    expect(
      within(item).getByText("landing-page.md · 1,240 מילים"),
    ).toBeTruthy();
    expect(within(item).getByText("$1.92")).toBeTruthy();
    expect(within(item).getByText("לפני שעה")).toBeTruthy();
    expect(
      within(item).getByRole("link", { name: "צפייה" }).getAttribute("href"),
    ).toBe("/tasks/147");
    expect(within(item).getByRole("button", { name: "דחייה" })).toBeTruthy();
    expect(within(item).getByRole("button", { name: "אישור" })).toBeTruthy();
    expect(
      screen.getByLabelText("הערה לסוכן (נשלחת עם האישור או הדחייה)"),
    ).toBeTruthy();
  });

  it("approves with the note and moves the item at once", async () => {
    let resolve!: (r: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    vi.stubGlobal("fetch", fetchMock);
    renderView();

    fireEvent.change(
      screen.getByLabelText("הערה לסוכן (נשלחת עם האישור או הדחייה)"),
      { target: { value: "מעולה" } },
    );
    const item = screen.getByRole("article", { name: /סוכן מחקר/ });
    fireEvent.click(within(item).getByRole("button", { name: "אישור" }));

    // Optimistic: gone from the pending list before the server answers.
    await waitFor(() =>
      expect(screen.queryByRole("article", { name: /סוכן מחקר/ })).toBeNull(),
    );
    expect(screen.getByRole("button", { name: "ממתינים · 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "אושרו היום · 2" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/approvals/a142",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ decision: "approved", note: "מעולה" }),
      }),
    );

    resolve(
      new Response(
        JSON.stringify({
          approval: {
            ...data.pending[1],
            status: "approved",
            decidedAtMs: nowMs,
            decidedByName: "ליאור",
            note: "מעולה",
          },
        }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "אושרו היום · 2" }));
    await waitFor(() =>
      expect(screen.getByText("אושר ע״י ליאור")).toBeTruthy(),
    );
    expect(screen.getByText("הערה: מעולה")).toBeTruthy();
  });

  it("puts the item back when the server refuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "POST"
          ? new Response(JSON.stringify({ error: "already_decided" }), {
              status: 409,
            })
          : new Response(JSON.stringify(data)),
      ),
    );
    renderView();
    const item = screen.getByRole("article", { name: /סוכן תוכן/ });
    fireEvent.click(within(item).getByRole("button", { name: "דחייה" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "מישהו כבר החליט על הבקשה הזו.",
      ),
    );
    expect(screen.getByRole("article", { name: /סוכן תוכן/ })).toBeTruthy();
  });

  it("keeps the queue and the note when a background refetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    const client = renderView();
    const note = () =>
      screen.getByLabelText(
        "הערה לסוכן (נשלחת עם האישור או הדחייה)",
      ) as HTMLTextAreaElement;
    fireEvent.change(note(), { target: { value: "חצי הער" } });
    await client.refetchQueries({ queryKey: approvalsQueryKey });
    await waitFor(() =>
      expect(client.getQueryState(approvalsQueryKey)?.status).toBe("error"),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(note().value).toBe("חצי הער");
  });

  it("shows the error card when nothing was loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApprovalsView />
      </QueryClientProvider>,
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "לא הצלחנו לטעון את תור האישורים.",
    );
  });

  it("shows decided requests in their tab, without actions", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "אושרו היום · 1" }));
    const item = screen.getByRole("article");
    expect(within(item).getByText("אושר ע״י דנה")).toBeTruthy();
    expect(within(item).queryByRole("button")).toBeNull();
    expect(screen.queryByLabelText(/הערה לסוכן/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "נדחו · 0" }));
    expect(screen.getByText("אין בקשות שנדחו.")).toBeTruthy();
  });

  it("viewers see the queue but cannot decide", () => {
    renderView({ ...data, canDecide: false });
    expect(screen.queryByRole("button", { name: "אישור" })).toBeNull();
    expect(screen.queryByRole("button", { name: "דחייה" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "צפייה" })).toHaveLength(2);
  });
});
