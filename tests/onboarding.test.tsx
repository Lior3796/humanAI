// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ownerDisplayName,
  parseInvites,
  workspaceSlug,
} from "@/lib/onboarding/invites";

// The server action is replaced: these tests check the screen, not the DB.
const createWorkspace =
  vi.fn<(prev: unknown, data: FormData) => Promise<{ status: "idle" }>>();
createWorkspace.mockResolvedValue({ status: "idle" });
vi.mock("@/app/(auth)/onboarding/actions", () => ({
  createWorkspace: (prev: unknown, data: FormData) =>
    createWorkspace(prev, data),
}));

const { OnboardingWizard } =
  await import("@/components/onboarding/onboarding-wizard");

afterEach(() => {
  cleanup();
  createWorkspace.mockClear();
});

describe("parseInvites", () => {
  it("pairs emails with roles, skips empty rows, lower-cases", () => {
    expect(
      parseInvites(
        ["Dana@Solid.co.il", "", " yoni@solid.co.il "],
        ["admin", "member", "viewer"],
      ),
    ).toEqual({
      invites: [
        { email: "dana@solid.co.il", role: "admin" },
        { email: "yoni@solid.co.il", role: "viewer" },
      ],
      invalidRows: [],
    });
  });

  it("reports invalid rows by index", () => {
    expect(parseInvites(["ok@a.co", "nope", "x@"], []).invalidRows).toEqual([
      1, 2,
    ]);
  });

  it("drops duplicates and the inviter's own email; unknown role is member", () => {
    expect(
      parseInvites(
        ["me@a.co", "b@a.co", "B@a.co"],
        ["admin", "owner", "admin"],
        "Me@a.co",
      ).invites,
    ).toEqual([{ email: "b@a.co", role: "member" }]);
  });
});

describe("workspaceSlug and ownerDisplayName", () => {
  it("makes an ASCII slug with the suffix, also for Hebrew names", () => {
    expect(workspaceSlug("SOLID Studio!", "a1b2c3")).toBe(
      "solid-studio-a1b2c3",
    );
    expect(workspaceSlug("שיווק", "a1b2c3")).toBe("workspace-a1b2c3");
  });

  it("uses the profile name, else the email's local part", () => {
    expect(ownerDisplayName("lior@solid.co.il", { full_name: "ליאור" })).toBe(
      "ליאור",
    );
    expect(ownerDisplayName("lior@solid.co.il", {})).toBe("lior");
  });
});

describe("OnboardingWizard", () => {
  function render02() {
    render(<OnboardingWizard />);
    fireEvent.change(screen.getByLabelText("שם ה-workspace"), {
      target: { value: "SOLID" },
    });
    fireEvent.click(screen.getByRole("button", { name: "המשך להזמנת חברים" }));
  }

  it("step 1 needs a workspace name", () => {
    render(<OnboardingWizard />);
    fireEvent.click(screen.getByRole("button", { name: "המשך להזמנת חברים" }));
    expect(screen.getByText("השם חסר. הוסף שם כדי להמשיך.")).toBeTruthy();
    expect(screen.queryByText("מי עובד איתך?")).toBeNull();
  });

  it("step 2 matches the design: stepper, three rows, AI note, actions", () => {
    render02();
    expect(screen.getByRole("heading", { name: "מי עובד איתך?" })).toBeTruthy();
    const steps = screen.getAllByRole("listitem");
    expect(steps.map((s) => s.textContent)).toEqual([
      "Workspace",
      "2הזמנת חברים",
      "3פרויקט ראשון",
    ]);
    expect(steps[1].getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "1",
    );
    expect(screen.getAllByLabelText("אימייל")).toHaveLength(3);
    expect(screen.getAllByLabelText("תפקיד")).toHaveLength(3);
    expect(screen.getByText(/סוכנים לא תופסים מקום בצוות/)).toBeTruthy();
    for (const name of ["עוד חבר", "חזרה", "דלג", "המשך לפרויקט ראשון"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    // Only the agent avatar is lime; the main button is black.
    expect(
      screen
        .getByRole("button", { name: "המשך לפרויקט ראשון" })
        .getAttribute("data-variant"),
    ).toBe("ink");
  });

  it("'עוד חבר' adds a row and 'חזרה' goes back with the name kept", () => {
    render02();
    fireEvent.click(screen.getByRole("button", { name: "עוד חבר" }));
    expect(screen.getAllByLabelText("אימייל")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "חזרה" }));
    expect(
      (screen.getByLabelText("שם ה-workspace") as HTMLInputElement).value,
    ).toBe("SOLID");
  });

  it("submits the name, emails and roles", async () => {
    render02();
    fireEvent.change(screen.getAllByLabelText("אימייל")[0], {
      target: { value: "dana@solid.co.il" },
    });
    fireEvent.change(screen.getAllByLabelText("תפקיד")[0], {
      target: { value: "admin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "המשך לפרויקט ראשון" }));
    await waitFor(() => expect(createWorkspace).toHaveBeenCalledTimes(1));
    const data = createWorkspace.mock.calls[0][1];
    expect(data.get("workspace")).toBe("SOLID");
    expect(data.getAll("email")).toEqual(["dana@solid.co.il", "", ""]);
    expect(data.getAll("role")).toEqual(["admin", "member", "member"]);
    expect(data.get("skip")).toBeNull();
  });

  it("'דלג' submits with skip=1", async () => {
    render02();
    fireEvent.click(screen.getByRole("button", { name: "דלג" }));
    await waitFor(() => expect(createWorkspace).toHaveBeenCalledTimes(1));
    expect(createWorkspace.mock.calls[0][1].get("skip")).toBe("1");
  });
});
