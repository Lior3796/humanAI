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
import { ProfileView } from "@/components/profile/profile-view";
import type { ProfileData } from "@/db/profile";
import { DEFAULT_PREFERENCES, THEME_COOKIE } from "@/lib/profile/prefs";
import { profileQueryKey } from "@/lib/profile/query";
import { sidebarQueryKey } from "@/lib/sidebar/query";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-theme");
  document.cookie = `${THEME_COOKIE}=; max-age=0; path=/`;
});

const data: ProfileData = {
  user: {
    email: "lior@example.com",
    displayName: "ליאור",
    role: "owner",
    workspaceName: "SOLID",
  },
  preferences: DEFAULT_PREFERENCES,
};

function renderView(d: ProfileData = data) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(profileQueryKey, d);
  client.setQueryData(sidebarQueryKey, {
    workspaceName: "SOLID",
    activeAgents: [],
    userName: d.user.displayName,
    pendingApprovals: 3,
  });
  render(
    <QueryClientProvider client={client}>
      <ProfileView />
    </QueryClientProvider>,
  );
  return client;
}

describe("ProfileView", () => {
  it("renders the design's fields and notification table", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "פרופיל והתראות" }),
    ).toBeTruthy();
    expect(screen.getByText("SOLID / ליאור")).toBeTruthy();
    expect(screen.getByText("Owner · SOLID")).toBeTruthy();
    expect((screen.getByLabelText("שם מלא") as HTMLInputElement).value).toBe(
      "ליאור",
    );
    const email = screen.getByLabelText("אימייל") as HTMLInputElement;
    expect(email.value).toBe("lior@example.com");
    expect(email.readOnly).toBe(true);
    expect(
      (screen.getByLabelText("ערכת נושא") as HTMLSelectElement).value,
    ).toBe("light");

    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(6);
    const box = (name: string) =>
      screen.getByRole("checkbox", { name }) as HTMLInputElement;
    expect(box("סוכן חרג מתקציב: באפליקציה").checked).toBe(true);
    expect(box("סוכן חרג מתקציב: במייל").checked).toBe(false);
    expect(box("סיכום יומי: באפליקציה").checked).toBe(false);
  });

  it("saves the form and switches to the dark theme", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          user: { ...data.user, displayName: body.displayName },
          preferences: {
            theme: body.theme,
            language: body.language,
            notifications: body.notifications,
          },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = renderView();

    fireEvent.change(screen.getByLabelText("שם מלא"), {
      target: { value: " ליאור  סולומון " },
    });
    fireEvent.change(screen.getByLabelText("ערכת נושא"), {
      target: { value: "dark" },
    });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "סיכום יומי: באפליקציה" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "שמירה" }));

    await waitFor(() => expect(screen.getByText("נשמר")).toBeTruthy());
    // The sidebar shows the new name without a refresh (#48).
    expect(client.getQueryData(sidebarQueryKey)).toEqual({
      workspaceName: "SOLID",
      activeAgents: [],
      userName: "ליאור סולומון",
      pendingApprovals: 3,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/profile");
    const sent = JSON.parse(String(init?.body));
    expect(sent).toMatchObject({
      displayName: "ליאור סולומון",
      theme: "dark",
      language: "he",
    });
    expect(sent.notifications.daily_digest).toEqual({ app: true, email: true });
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.cookie).toContain(`${THEME_COOKIE}=dark`);
  });

  it("asks for a name instead of saving an empty one", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderView();
    fireEvent.change(screen.getByLabelText("שם מלא"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירה" }));
    expect(screen.getByText("צריך שם מלא.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("applies the saved dark theme when it loads", () => {
    renderView({
      ...data,
      preferences: { ...DEFAULT_PREFERENCES, theme: "dark" },
    });
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });
});
