import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_ITEMS, activeNavItemId } from "../components/app-shell/nav-items";

const root = join(import.meta.dirname, "..");

// Every in-app route in the screen map (design/DESIGN.md), with the sidebar
// item that is `.nav-on` in its design/screens/ file.
const SCREEN_ROUTES: [route: string, page: string, active: string | null][] = [
  ["/", "app/(app)/page.tsx", "dashboard"],
  ["/projects", "app/(app)/projects/page.tsx", "projects"],
  ["/projects/p1/board", "app/(app)/projects/[id]/board/page.tsx", "board"],
  ["/projects/p1/list", "app/(app)/projects/[id]/list/page.tsx", "board"],
  ["/tasks/142", "app/(app)/tasks/[id]/page.tsx", "board"],
  ["/tasks/142/agent/new", "app/(app)/tasks/[id]/agent/new/page.tsx", "board"],
  ["/runs/3", "app/(app)/runs/[id]/page.tsx", "agents"],
  ["/tasks/142/agents", "app/(app)/tasks/[id]/agents/page.tsx", "agents"],
  ["/approvals", "app/(app)/approvals/page.tsx", "approvals"],
  ["/agents", "app/(app)/agents/page.tsx", "agents"],
  ["/settings", "app/(app)/settings/page.tsx", "settings"],
  ["/profile", "app/(app)/profile/page.tsx", null],
];

describe("app shell navigation", () => {
  it.each(SCREEN_ROUTES)("%s has a page under the shell", (_route, page) => {
    expect(existsSync(join(root, page))).toBe(true);
  });

  it.each(SCREEN_ROUTES)("%s marks the right nav item", (route, _p, active) => {
    expect(activeNavItemId(route)).toBe(active);
  });

  it("matches the design's nav order", () => {
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      "דשבורד",
      "פרויקטים",
      "לוח משימות",
      "סוכנים",
      "אישורים",
      "הגדרות",
    ]);
  });

  it("every nav item is active on its own href", () => {
    for (const item of NAV_ITEMS) {
      expect(activeNavItemId(item.href)).toBe(item.id);
    }
  });

  it("the board link opens the user's first project through /board", () => {
    expect(NAV_ITEMS.find((i) => i.id === "board")?.href).toBe("/board");
    expect(activeNavItemId("/projects/abc/board")).toBe("board");
  });

  it.each(["/login", "/signup", "/onboarding"])(
    "%s has a page outside the shell",
    (route) => {
      expect(existsSync(join(root, `app/(auth)${route}/page.tsx`))).toBe(true);
    },
  );
});
