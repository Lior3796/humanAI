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
import { BoardView } from "@/components/board/board-view";
import type { BoardCard, BoardData } from "@/db/board";
import { boardQueryKey } from "@/lib/board/query";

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

// No realtime connection in unit tests.
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    throw new Error("not configured");
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PROJECT = "20000000-0000-4000-8000-000000000001";

const card = (
  c: Partial<BoardCard> & Pick<BoardCard, "number" | "title" | "status">,
): BoardCard => ({
  id: `id-${c.number}`,
  assigneeKind: null,
  assigneeName: null,
  chip: null,
  chipAi: false,
  costUsd: null,
  position: 1,
  mine: false,
  ...c,
});

/** Part of the seeded שיווק Q1 board (see tests/db/board.test.ts). */
const data: BoardData = {
  workspace: { name: "SOLID" },
  project: { id: PROJECT, name: "שיווק Q1" },
  canEdit: true,
  cards: [
    card({
      number: 150,
      title: "שיחת היכרות עם ספק",
      status: "todo",
      assigneeKind: "human",
      assigneeName: "ליאור",
      mine: true,
    }),
    card({
      number: 155,
      title: "סיכום פגישת צוות",
      status: "todo",
      position: 2,
      assigneeKind: "agent",
      assigneeName: "סוכן סיכום",
      chip: "מחכה להתחלה",
    }),
    card({
      number: 142,
      title: "מחקר מתחרים בשוק",
      status: "in_progress",
      assigneeKind: "agent",
      assigneeName: "סוכן מחקר",
      chip: "רץ · 3 סוכני משנה",
      chipAi: true,
      costUsd: "0.84",
    }),
    card({
      number: 140,
      title: "עיצוב באנר",
      status: "done",
      assigneeKind: "human",
      assigneeName: "דנה",
    }),
  ],
};

function renderView(d: BoardData = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(boardQueryKey(PROJECT), d);
  render(
    <QueryClientProvider client={client}>
      <BoardView projectId={PROJECT} />
    </QueryClientProvider>,
  );
  return client;
}

const column = (name: string) => screen.getByRole("region", { name });

describe("BoardView", () => {
  it("renders the header, the four columns and the cards", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "שיווק Q1" }),
    ).toBeTruthy();
    expect(screen.getByText("פרויקטים / שיווק Q1")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /רשימה/ }).getAttribute("href"),
    ).toBe(`/projects/${PROJECT}/list`);

    expect(within(column("לביצוע")).getByRole("heading").textContent).toBe(
      "לביצוע 2",
    );
    expect(within(column("בעבודה")).getByRole("heading").textContent).toBe(
      "בעבודה 1",
    );
    expect(
      within(column("ממתין לאישור")).getByRole("heading").textContent,
    ).toBe("ממתין לאישור 0");

    const running = screen.getByRole("link", { name: /#142/ });
    expect(running.getAttribute("href")).toBe("/tasks/142");
    expect(
      within(running)
        .getByText("רץ · 3 סוכני משנה")
        .getAttribute("data-variant"),
    ).toBe("ai");
    expect(within(running).getByText("$0.84")).toBeTruthy();
    expect(
      within(screen.getByRole("link", { name: /#155/ }))
        .getByText("מחכה להתחלה")
        .getAttribute("data-variant"),
    ).toBe("default");
    // Cards are links the keyboard can pick up (dnd-kit).
    expect(running.getAttribute("aria-roledescription")).toBe(
      "משימה ניתנת לגרירה",
    );
    expect(running.getAttribute("role")).toBeNull();
  });

  it("filters by people, agents and mine", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "רק סוכנים" }));
    expect(screen.queryByRole("link", { name: /#150/ })).toBeNull();
    expect(screen.getByRole("link", { name: /#142/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "רק אנשים" }));
    expect(screen.queryByRole("link", { name: /#142/ })).toBeNull();
    expect(screen.getByRole("link", { name: /#140/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "שלי" }));
    expect(
      screen
        .getAllByRole("link", { name: /^#/ })
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/tasks/150"]);
    expect(
      screen.getByRole("button", { name: "שלי" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("adds a card from a column's +", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/board")
        ? new Response(JSON.stringify(data))
        : new Response(JSON.stringify({ ok: true, id: "x", number: 160 }), {
            status: 201,
          }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderView();
    fireEvent.click(
      within(column("הושלם")).getByRole("button", { name: "הוספת משימה" }),
    );
    const form = screen.getByRole("form", { name: "משימה חדשה בהושלם" });
    fireEvent.click(within(form).getByRole("button", { name: "הוסף" }));
    expect(within(form).getByText("צריך כותרת למשימה.")).toBeTruthy();

    fireEvent.change(within(form).getByLabelText("כותרת המשימה"), {
      target: { value: " סיכום  רבעון " },
    });
    fireEvent.click(within(form).getByRole("button", { name: "הוסף" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/projects/${PROJECT}/tasks`,
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ title: "סיכום רבעון", status: "done" }),
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
  });

  it("viewers get no add buttons", () => {
    renderView({ ...data, canEdit: false });
    expect(screen.queryByRole("button", { name: "הוספת משימה" })).toBeNull();
    expect(screen.queryByRole("button", { name: "משימה" })).toBeNull();
  });
});
