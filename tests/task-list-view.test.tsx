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
import { TaskListView } from "@/components/task-list/task-list-view";
import type { ListTask, TaskListData } from "@/db/task-list";
import { taskListQueryKey } from "@/lib/task-list/query";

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

const task = (t: Partial<ListTask> & { number: number }): ListTask => ({
  title: `משימה ${t.number}`,
  status: "todo",
  priority: "medium",
  dueDate: null,
  assigneeKind: null,
  assigneeName: null,
  costUsd: null,
  ...t,
});

const data: TaskListData = {
  workspace: { name: "SOLID" },
  project: { id: "q1", name: "שיווק Q1" },
  today: "2026-12-21",
  tasks: [
    task({
      number: 139,
      title: "מחקר מילות מפתח",
      status: "done",
      dueDate: "2026-12-18",
      assigneeKind: "agent",
      assigneeName: "סוכן מחקר",
      costUsd: 0.66,
    }),
    task({
      number: 142,
      title: "מחקר מתחרים בשוק",
      status: "in_progress",
      priority: "high",
      dueDate: "2026-12-22",
      assigneeKind: "agent",
      assigneeName: "סוכן מחקר",
      costUsd: 0.84,
    }),
    task({
      number: 138,
      title: "לסגור הצעת מחיר ללקוח",
      status: "in_progress",
      priority: "high",
      dueDate: "2026-12-21",
      assigneeKind: "human",
      assigneeName: "ליאור",
    }),
    task({
      number: 147,
      title: "כתיבת דף נחיתה",
      status: "awaiting_approval",
      dueDate: "2026-12-24",
      assigneeKind: "agent",
      assigneeName: "סוכן תוכן",
      costUsd: 1.92,
    }),
  ],
};

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(taskListQueryKey("q1"), data);
  render(
    <QueryClientProvider client={client}>
      <TaskListView projectId="q1" />
    </QueryClientProvider>,
  );
}

const rowNumbers = () =>
  within(screen.getByRole("table", { name: "משימות" }))
    .getAllByRole("row")
    .slice(1)
    .map((r) => r.querySelector("td:nth-child(2)")?.textContent);

describe("TaskListView", () => {
  it("renders the header, chips and rows in due-date order", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "שיווק Q1" }),
    ).toBeTruthy();
    expect(screen.getByText("פרויקטים / שיווק Q1 / רשימה")).toBeTruthy();
    expect(screen.getByRole("link", { name: /לוח/ }).getAttribute("href")).toBe(
      "/projects/q1/board",
    );
    expect(screen.getByText("4 משימות")).toBeTruthy();
    expect(
      (screen.getByRole("combobox", { name: "מיון" }) as HTMLSelectElement)
        .selectedOptions[0]?.textContent,
    ).toBe("מיון: תאריך יעד");

    expect(rowNumbers()).toEqual(["#138", "#142", "#147", "#139"]);

    const row142 = screen
      .getByRole("link", { name: "מחקר מתחרים בשוק" })
      .closest("tr")!;
    expect(within(row142).getByText("סוכן מחקר")).toBeTruthy();
    expect(within(row142).getByText("בעבודה")).toBeTruthy();
    expect(within(row142).getByText("גבוהה")).toBeTruthy();
    expect(within(row142).getByText("מחר")).toBeTruthy();
    expect(within(row142).getByText("$0.84")).toBeTruthy();
    expect(
      row142.querySelector("[data-slot=avatar]")?.getAttribute("data-kind"),
    ).toBe("agent");

    const row147 = screen
      .getByRole("link", { name: "כתיבת דף נחיתה" })
      .closest("tr")!;
    expect(
      within(row147).getByText("ממתין לאישור").getAttribute("data-variant"),
    ).toBe("ink");
    const row138 = screen
      .getByRole("link", { name: "לסגור הצעת מחיר ללקוח" })
      .closest("tr")!;
    expect(within(row138).getByText("—")).toBeTruthy();
    expect(within(row138).getByText("היום")).toBeTruthy();
  });

  it("sorts by a column header, then flips it", () => {
    renderView();
    const cost = screen.getByRole("button", { name: "עלות AI" });
    fireEvent.click(cost);
    expect(rowNumbers()).toEqual(["#139", "#142", "#147", "#138"]);
    expect(cost.closest("th")?.getAttribute("aria-sort")).toBe("ascending");

    fireEvent.click(cost);
    expect(rowNumbers()).toEqual(["#147", "#142", "#139", "#138"]);
    expect(cost.closest("th")?.getAttribute("aria-sort")).toBe("descending");

    fireEvent.click(screen.getByRole("button", { name: "#" }));
    expect(rowNumbers()).toEqual(["#138", "#139", "#142", "#147"]);
  });

  it("filters with the chips and counts what is left", () => {
    renderView();
    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי מבצע" }), {
      target: { value: "agent" },
    });
    expect(rowNumbers()).toEqual(["#142", "#147", "#139"]);
    expect(screen.getByText("3 משימות")).toBeTruthy();

    fireEvent.change(
      screen.getByRole("combobox", { name: "סינון לפי סטטוס" }),
      { target: { value: "todo" } },
    );
    expect(screen.getByText("אין משימות שמתאימות לסינון.")).toBeTruthy();
  });

  it("selects rows with the checkbox", () => {
    renderView();
    const box = screen.getByRole("checkbox", { name: "בחירה: #142" });
    fireEvent.click(box);
    expect((box as HTMLInputElement).checked).toBe(true);
  });
});
