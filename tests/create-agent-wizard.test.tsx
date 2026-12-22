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
import { CreateAgentWizard } from "@/components/agents/create-agent-wizard";
import type { AgentFormData } from "@/db/create-agent";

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

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

const data: AgentFormData = {
  task: { id: "t-142", number: 142, title: "מחקר מתחרים בשוק" },
  limits: { maxRunBudgetUsd: 3, maxAgentDepth: 3 },
  canEdit: true,
  hasAgent: false,
};

function renderWizard(d: AgentFormData = data) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CreateAgentWizard data={d} />
    </QueryClientProvider>,
  );
  return screen.getByRole("dialog", { name: "סוכן חדש למשימה #142" });
}

const checkedTools = (dialog: HTMLElement) =>
  within(within(dialog).getByRole("group", { name: "כלים מותרים" }))
    .getAllByRole("checkbox")
    .filter((c) => (c as HTMLInputElement).checked)
    .map((c) => (c as HTMLInputElement).value);

describe("CreateAgentWizard", () => {
  it("opens with the design's defaults", () => {
    const dialog = renderWizard();
    expect(
      within(dialog).getByText(/מחקר מתחרים בשוק · הסוכן יקבל/),
    ).toBeTruthy();
    expect(
      within(dialog)
        .getByRole("button", { name: "מחקר" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      (within(dialog).getByLabelText("הנחיות לסוכן") as HTMLTextAreaElement)
        .value,
    ).toMatch(/^אתה חוקר שוק/);
    expect(
      (
        within(dialog).getByLabelText(
          "מודל (דרך OpenRouter)",
        ) as HTMLSelectElement
      ).value,
    ).toBe("Claude Sonnet");
    expect(
      (within(dialog).getByLabelText("תקציב לריצה") as HTMLInputElement).value,
    ).toBe("$3.00");
    expect(
      (
        within(dialog).getByLabelText(
          "אישור לפני סיום המשימה",
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
    const depth = within(dialog).getByLabelText(
      "עומק סוכני משנה",
    ) as HTMLSelectElement;
    expect(depth.value).toBe("3");
    expect([...depth.options].map((o) => o.text)).toEqual([
      "ללא סוכני משנה",
      "רמה אחת",
      "עד 2 רמות",
      "עד 3 רמות",
    ]);
    expect(within(dialog).getByText("9 מתוך 10")).toBeTruthy();
    expect(checkedTools(dialog)).not.toContain("mcp_call");
    expect(within(dialog).getAllByText("חיצוני")).toHaveLength(3);
  });

  it("a template sets the tools and replaces untouched instructions", () => {
    const dialog = renderWizard();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "פירוק משימה" }),
    );
    expect(checkedTools(dialog)).toEqual([
      "create_subtask",
      "update_task",
      "post_comment",
      "spawn_agent",
      "request_approval",
      "ask_human",
    ]);
    const ins = within(dialog).getByLabelText(
      "הנחיות לסוכן",
    ) as HTMLTextAreaElement;
    expect(ins.value).toMatch(/^פרק את המשימה/);

    // Instructions the person wrote stay when the template changes.
    fireEvent.change(ins, { target: { value: "ההנחיות שלי" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "קוד" }));
    expect(ins.value).toBe("ההנחיות שלי");
    expect(checkedTools(dialog)).toContain("mcp_call");
  });

  it("checks the budget before sending", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const dialog = renderWizard();
    const budget = within(dialog).getByLabelText("תקציב לריצה");

    fireEvent.change(budget, { target: { value: "הרבה" } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "צור והפעל סוכן" }),
    );
    expect(within(dialog).getByText("סכום בדולרים, למשל $3.00")).toBeTruthy();

    fireEvent.change(budget, { target: { value: "$4" } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "צור והפעל סוכן" }),
    );
    expect(
      within(dialog).getByText("עד $3.00 לריצה (הגדרות ה-workspace)"),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates the agent and opens its run", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            agentId: "a1",
            runId: "r1",
            runNumber: 1,
            enqueued: true,
          }),
          { status: 201 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const dialog = renderWizard();

    fireEvent.change(within(dialog).getByLabelText("מודל (דרך OpenRouter)"), {
      target: { value: "GPT" },
    });
    fireEvent.change(within(dialog).getByLabelText("תקציב לריצה"), {
      target: { value: "2.5" },
    });
    fireEvent.click(within(dialog).getByLabelText("אוטונומי לגמרי"));
    fireEvent.change(within(dialog).getByLabelText("עומק סוכני משנה"), {
      target: { value: "1" },
    });
    fireEvent.click(
      within(dialog).getByRole("checkbox", { name: /web_search/ }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "צור והפעל סוכן" }),
    );

    await waitFor(() => expect(push).toHaveBeenCalledWith("/runs/r1"));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/tasks/142/agent");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      template: "research",
      model: "GPT",
      budgetUsd: 2.5,
      approvalPolicy: "autonomous",
      maxDepth: 1,
    });
    expect(body.tools).not.toContain("web_search");
    expect(body.tools).toHaveLength(8);
  });

  it("shows the server's refusal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }),
      ),
    );
    const dialog = renderWizard();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "צור והפעל סוכן" }),
    );
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "אין לך הרשאה להוסיף סוכן למשימה הזו.",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("closes with Escape and the close button goes back to the task", () => {
    const dialog = renderWizard();
    expect(
      within(dialog).getByRole("link", { name: "סגירה" }).getAttribute("href"),
    ).toBe("/tasks/142");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(push).toHaveBeenCalledWith("/tasks/142");
  });
});
