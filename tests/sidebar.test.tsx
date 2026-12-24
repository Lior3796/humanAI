// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SidebarContent,
  SidebarSections,
} from "@/components/app-shell/sidebar-content";
import type { SidebarData } from "@/db/sidebar";
import { sidebarQueryKey } from "@/lib/sidebar/query";

vi.mock("next/navigation", () => ({ usePathname: () => "/approvals" }));
vi.mock("@/app/auth/actions", () => ({ signOut: vi.fn() }));

afterEach(cleanup);

function renderSidebar(data: SidebarData) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sidebarQueryKey, data);
  render(
    <QueryClientProvider client={client}>
      <SidebarContent />
    </QueryClientProvider>,
  );
  return client;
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
    const client = renderSidebar({ userName: "יוני", pendingApprovals: 1 });
    client.setQueryData(sidebarQueryKey, {
      userName: "דנה",
      pendingApprovals: 0,
    });
    await waitFor(() => expect(approvalsLink().textContent).toBe("אישורים"));
    expect(profileLink()?.textContent).toBe("דנה");
    expect(screen.getByText("ד")).toBeTruthy();
  });

  it("shows no badge or name while loading, but can sign out", () => {
    render(<SidebarSections />);
    expect(approvalsLink().textContent).toBe("אישורים");
    expect(profileLink()).toBeUndefined();
    expect(screen.getByRole("button", { name: "יציאה" })).toBeTruthy();
  });
});
