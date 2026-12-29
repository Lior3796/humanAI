// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SidebarContent,
  SidebarSections,
} from "@/components/app-shell/sidebar-content";
import type { SidebarData } from "@/db/sidebar";
import { sidebarQueryKey } from "@/lib/sidebar/query";

let pathname = "/projects";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/app/auth/actions", () => ({ signOut: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  pathname = "/projects";
});

const base = { workspaceName: "SOLID", activeAgents: [] };

function renderSidebar(part: Partial<SidebarData>) {
  const data = { ...base, userName: "יוני", pendingApprovals: 0, ...part };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sidebarQueryKey, data);
  const ui = () => (
    <QueryClientProvider client={client}>
      <SidebarContent />
    </QueryClientProvider>
  );
  const { rerender } = render(ui());
  return { client, rerender: () => rerender(ui()) };
}

const approvalsLink = () => screen.getByRole("link", { name: /^אישורים/ });
const profileLink = () =>
  screen
    .getAllByRole("link")
    .find((a) => a.getAttribute("href") === "/profile");

describe("sidebar", () => {
  it("shows the pending approvals and the signed-in user", () => {
    renderSidebar({ userName: "יוני", pendingApprovals: 2 });
    expect(approvalsLink().textContent).toBe("אישורים2");
    expect(profileLink()?.textContent).toBe("יוני");
    expect(screen.getByText("י")).toBeTruthy();
    expect(screen.queryByText("ליאור")).toBeNull();
  });

  it("follows the cached data and hides the badge at 0", async () => {
    const { client } = renderSidebar({ userName: "יוני", pendingApprovals: 1 });
    client.setQueryData(sidebarQueryKey, {
      ...base,
      userName: "דנה",
      pendingApprovals: 0,
    });
    await waitFor(() => expect(approvalsLink().textContent).toBe("אישורים"));
    expect(profileLink()?.textContent).toBe("דנה");
    expect(screen.getByText("ד")).toBeTruthy();
  });

  it("refetches on in-app navigation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ ...base, userName: "יוני", pendingApprovals: 2 }),
      ),
    );
    const { rerender } = renderSidebar({
      userName: "יוני",
      pendingApprovals: 1,
    });
    expect(fetch).not.toHaveBeenCalled();
    pathname = "/agents";
    rerender();
    await waitFor(() => expect(approvalsLink().textContent).toBe("אישורים2"));
  });

  it("refetches every 30 seconds while the tab is visible", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ ...base, userName: "יוני", pendingApprovals: 2 }),
      ),
    );
    renderSidebar({ userName: "יוני", pendingApprovals: 1 });
    await act(() => vi.advanceTimersByTimeAsync(29_000));
    expect(approvalsLink().textContent).toBe("אישורים1");
    await act(() => vi.advanceTimersByTimeAsync(1_100));
    expect(approvalsLink().textContent).toBe("אישורים2");
  });

  const agentItems = () =>
    within(
      screen.getByRole("list", { name: "סוכנים פעילים עכשיו" }),
    ).queryAllByRole("listitem");

  it("shows the workspace's name and its running agents (#49, #50)", () => {
    renderSidebar({
      workspaceName: "Acme",
      activeAgents: [{ id: "a1", name: "Acme agent", taskNumber: 1 }],
    });
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.queryByText("SOLID")).toBeNull();
    expect(agentItems().map((li) => li.textContent)).toEqual([
      "AIAcme agent · #1",
    ]);
  });

  it("lists no agents for a workspace without any (#50)", () => {
    renderSidebar({ workspaceName: "חדש" });
    expect(screen.getByText("חדש")).toBeTruthy();
    expect(agentItems()).toEqual([]);
  });

  it("shows no badge or name while loading, but can sign out", () => {
    render(<SidebarSections />);
    expect(approvalsLink().textContent).toBe("אישורים");
    expect(profileLink()).toBeUndefined();
    expect(screen.getByRole("button", { name: "יציאה" })).toBeTruthy();
  });
});
