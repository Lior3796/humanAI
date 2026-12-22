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
import { SettingsView } from "@/components/settings/settings-view";
import type { SettingsView as SettingsData } from "@/lib/settings/load";
import { settingsQueryKey } from "@/lib/settings/query";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const data: SettingsData = {
  workspace: {
    name: "SOLID",
    monthlyBudgetUsd: 500,
    maxRunBudgetUsd: 5,
    maxAgentDepth: 3,
  },
  myRole: "owner",
  canEdit: true,
  members: [
    { userId: "u-lior", displayName: "ליאור", role: "owner" },
    { userId: "u-dana", displayName: "דנה", role: "admin" },
    { userId: "u-yoni", displayName: "יוני", role: "member" },
    { userId: "u-roni", displayName: "רוני", role: "viewer" },
  ],
  invitations: [],
  openRouterKey: "sk-or-••••••••4f2a",
};

function renderView(d: SettingsData = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(settingsQueryKey, d);
  render(
    <QueryClientProvider client={client}>
      <SettingsView />
    </QueryClientProvider>,
  );
  return client;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("SettingsView", () => {
  it("shows the design's sections with the stored values", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "הגדרות Workspace" }),
    ).toBeTruthy();
    expect(screen.getByText("SOLID / הגדרות")).toBeTruthy();
    expect(
      screen.getByRole("tab", { name: "כללי" }).getAttribute("aria-selected"),
    ).toBe("true");

    const members = screen.getByRole("region", { name: "חברים ותפקידים" });
    const selects = within(members).getAllByRole("combobox");
    expect(selects.map((s) => (s as HTMLSelectElement).value)).toEqual([
      "owner",
      "admin",
      "member",
      "viewer",
    ]);
    expect((selects[0] as HTMLSelectElement).disabled).toBe(true);

    expect(
      (screen.getByLabelText("תקציב AI חודשי") as HTMLInputElement).value,
    ).toBe("$500");
    expect(
      (screen.getByLabelText("מקסימום לריצה") as HTMLInputElement).value,
    ).toBe("$5.00");
    expect(
      (screen.getByLabelText("עומק סוכני משנה מקסימלי") as HTMLInputElement)
        .value,
    ).toBe("3");
    expect(
      (screen.getByLabelText("מפתח OpenRouter") as HTMLInputElement).value,
    ).toBe("sk-or-••••••••4f2a");

    const models = screen.getByRole("region", { name: "מודלים מותרים" });
    expect(within(models).getAllByRole("checkbox")).toHaveLength(5);
  });

  it("saves budgets and changed roles only", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return json({
        ...data,
        workspace: { ...data.workspace, monthlyBudgetUsd: 750 },
        members: data.members.map((m) =>
          m.userId === "u-yoni" ? { ...m, role: body.roles[0].role } : m,
        ),
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderView();

    fireEvent.change(screen.getByLabelText("תקציב AI חודשי"), {
      target: { value: "$750" },
    });
    fireEvent.change(screen.getByLabelText("תפקיד: יוני"), {
      target: { value: "viewer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירה" }));

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe("נשמר"),
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/settings");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      monthlyBudgetUsd: "$750",
      maxRunBudgetUsd: "$5.00",
      maxAgentDepth: "3",
      roles: [{ userId: "u-yoni", role: "viewer" }],
    });
    expect(
      (screen.getByLabelText("תקציב AI חודשי") as HTMLInputElement).value,
    ).toBe("$750");
  });

  it("shows field errors from the server", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json(
          { error: "invalid", errors: { depth: "מספר שלם בין 1 ל-10." } },
          400,
        ),
      ),
    );
    renderView();
    fireEvent.change(screen.getByLabelText("עומק סוכני משנה מקסימלי"), {
      target: { value: "99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירה" }));
    await waitFor(() =>
      expect(screen.getByText("מספר שלם בין 1 ל-10.")).toBeTruthy(),
    );
    expect(
      screen
        .getByLabelText("עומק סוכני משנה מקסימלי")
        .getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("invites a member and lists the pending invitation", async () => {
    const fetchMock = vi.fn(async () =>
      json(
        {
          invitation: { email: "new@example.com", role: "admin" },
          emailed: true,
        },
        201,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderView();

    fireEvent.click(screen.getByRole("button", { name: "הזמנה" }));
    const group = screen.getByRole("group", { name: "הזמנת חבר" });
    fireEvent.change(within(group).getByLabelText("אימייל להזמנה"), {
      target: { value: "new@example.com" },
    });
    fireEvent.change(within(group).getByLabelText("תפקיד להזמנה"), {
      target: { value: "admin" },
    });
    fireEvent.click(within(group).getByRole("button", { name: "שלח הזמנה" }));

    await waitFor(() =>
      expect(screen.getByText("new@example.com")).toBeTruthy(),
    );
    expect(screen.getByText("הוזמן")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "הזמנת חבר" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/settings/invitations",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "new@example.com", role: "admin" }),
      }),
    );
  });

  it("is read-only for members", () => {
    renderView({ ...data, myRole: "member", canEdit: false });
    expect(screen.queryByRole("button", { name: "הזמנה" })).toBeNull();
    const save = screen.getByRole("button", { name: "שמירה" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByLabelText("תקציב AI חודשי") as HTMLInputElement).disabled,
    ).toBe(true);
    for (const s of screen.getAllByRole("combobox")) {
      expect((s as HTMLSelectElement).disabled).toBe(true);
    }
  });
});
