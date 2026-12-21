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
import { ProjectsView } from "@/components/projects/projects-view";
import type { ProjectSummary, ProjectsData } from "@/db/projects";
import { projectsQueryKey } from "@/lib/projects/query";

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const project = (p: Partial<ProjectSummary> & { id: string; name: string }) =>
  ({
    taskCount: 0,
    doneCount: 0,
    activeAgents: 0,
    agentCount: 0,
    people: [],
    mine: false,
    ...p,
  }) satisfies ProjectSummary;

const data: ProjectsData = {
  workspace: { name: "SOLID" },
  canCreate: true,
  projects: [
    project({
      id: "q1",
      name: "שיווק Q1",
      taskCount: 24,
      doneCount: 15,
      activeAgents: 3,
      agentCount: 3,
      people: ["ליאור", "דנה"],
      mine: true,
    }),
    project({ id: "sales", name: "מכירות", taskCount: 18, people: ["דנה"] }),
  ],
};

function renderView(d: ProjectsData = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(projectsQueryKey, d);
  render(
    <QueryClientProvider client={client}>
      <ProjectsView />
    </QueryClientProvider>,
  );
  return client;
}

describe("ProjectsView", () => {
  it("renders the header, filters and a card per project", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "פרויקטים" }),
    ).toBeTruthy();
    expect(screen.getByText("SOLID")).toBeTruthy();

    const filters = screen.getByRole("group", { name: "סינון פרויקטים" });
    expect(
      within(filters)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["הכול · 2", "עם סוכנים פעילים · 1", "שלי · 1"]);

    const q1 = screen.getByRole("link", { name: /שיווק Q1/ });
    expect(q1.getAttribute("href")).toBe("/projects/q1/board");
    expect(within(q1).getByText("24 משימות · 3 סוכנים פעילים")).toBeTruthy();
    expect(within(q1).getByText("63% הושלם")).toBeTruthy();
    expect(
      within(q1).getByText("AI", { selector: "[data-slot=badge]" }),
    ).toBeTruthy();
    // Humans are circles, the agent a rounded square.
    const avatars = q1.querySelectorAll("[data-slot=avatar]");
    expect([...avatars].map((a) => a.getAttribute("data-kind"))).toEqual([
      "human",
      "human",
      "agent",
    ]);

    const sales = screen.getByRole("link", { name: /מכירות/ });
    expect(within(sales).getByText("18 משימות · ללא סוכנים")).toBeTruthy();
    expect(sales.querySelector("[data-slot=badge]")).toBeNull();
  });

  it("filters the grid", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /עם סוכנים פעילים/ }));
    expect(screen.queryByRole("link", { name: /מכירות/ })).toBeNull();
    expect(screen.getByRole("link", { name: /שיווק Q1/ })).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: /עם סוכנים פעילים/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("creates a project and shows it in the grid at once", async () => {
    let resolve!: (r: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    vi.stubGlobal("fetch", fetchMock);
    renderView();

    fireEvent.click(screen.getByRole("button", { name: "פרויקט חדש" }));
    const form = screen.getByRole("form", { name: "פרויקט חדש" });
    fireEvent.change(within(form).getByLabelText("שם הפרויקט"), {
      target: { value: "  השקת מוצר " },
    });
    fireEvent.click(within(form).getByRole("button", { name: "צור פרויקט" }));

    // Optimistic: the card is there before the server answers.
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /השקת מוצר/ })).toBeTruthy(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "השקת מוצר" }),
      }),
    );

    resolve(
      new Response(
        JSON.stringify({
          project: project({
            id: "new-id",
            name: "השקת מוצר",
            people: ["ליאור"],
            mine: true,
          }),
        }),
        { status: 201 },
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: /השקת מוצר/ }).getAttribute("href"),
      ).toBe("/projects/new-id/board"),
    );
    expect(screen.queryByRole("form", { name: "פרויקט חדש" })).toBeNull();
  });

  it("asks for a name and keeps the form when the server refuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "forbidden" }), {
            status: 403,
          }),
      ),
    );
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /פרויקט חדש מתבנית/ }));
    const form = screen.getByRole("form", { name: "פרויקט חדש" });

    fireEvent.click(within(form).getByRole("button", { name: "צור פרויקט" }));
    expect(within(form).getByText("צריך שם לפרויקט.")).toBeTruthy();

    fireEvent.change(within(form).getByLabelText("שם הפרויקט"), {
      target: { value: "X" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "צור פרויקט" }));
    await waitFor(() =>
      expect(within(form).getByText("אין לך הרשאה ליצור פרויקט.")).toBeTruthy(),
    );
    expect(screen.queryByRole("link", { name: /^X/ })).toBeNull();
  });

  it("hides creating from viewers", () => {
    renderView({ ...data, canCreate: false });
    expect(screen.queryByRole("button", { name: /פרויקט חדש/ })).toBeNull();
  });
});
