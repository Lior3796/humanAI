// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewTaskButton } from "@/components/tasks/new-task-button";
import type { ProjectsData } from "@/db/projects";
import { projectsQueryKey } from "@/lib/projects/query";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  push.mockReset();
});

const project = (id: string, name: string) => ({
  id,
  name,
  taskCount: 0,
  doneCount: 0,
  activeAgents: 0,
  agentCount: 0,
  people: [],
  mine: true,
});

function open(data: Partial<ProjectsData> = {}, projectId?: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(projectsQueryKey, {
    workspace: { name: "SOLID" },
    canCreate: true,
    projects: [project("p1", "שיווק"), project("p2", "אתר")],
    ...data,
  });
  render(
    <QueryClientProvider client={client}>
      <NewTaskButton label="משימה חדשה" projectId={projectId} />
    </QueryClientProvider>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "משימה חדשה" }));
}

const title = () => screen.getByLabelText("כותרת המשימה");
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "יצירת משימה" }));

describe("new task button (#51)", () => {
  it("opens an empty form with the title focused", () => {
    open();
    expect(screen.getByRole("dialog", { name: "משימה חדשה" })).toBeTruthy();
    expect((title() as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(title());
  });

  it("creates the task in the chosen project and opens it", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ ok: true, number: 170 }, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    open({}, "p2");
    fireEvent.change(title(), { target: { value: "  דוח   חודשי " } });
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/tasks/170"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects/p2/tasks",
      expect.objectContaining({
        body: JSON.stringify({ title: "דוח חודשי", status: "todo" }),
      }),
    );
  });

  it("asks for a title and sends nothing without one", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    open();
    submit();
    expect(screen.getByText("צריך כותרת למשימה.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the form and says so when saving fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "x" }, { status: 500 })),
    );
    open();
    fireEvent.change(title(), { target: { value: "דוח" } });
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "לא הצלחנו להוסיף את המשימה.",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("closes on ביטול and on Escape", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "ביטול" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "משימה חדשה" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends a workspace without projects to create one", () => {
    open({ projects: [] });
    expect(
      screen.getByRole("link", { name: "לפרויקטים" }).getAttribute("href"),
    ).toBe("/projects");
    expect(screen.queryByRole("button", { name: "יצירת משימה" })).toBeNull();
  });

  it("tells a viewer they cannot add tasks", () => {
    open({ canCreate: false });
    expect(screen.getByText("אין לך הרשאה להוסיף משימה.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "יצירת משימה" })).toBeNull();
  });
});
