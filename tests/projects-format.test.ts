import { describe, expect, it } from "vitest";
import type { ProjectSummary } from "@/db/projects";
import {
  isValidProjectName,
  matchesFilter,
  normalizeProjectName,
  PROJECT_NAME_MAX,
  projectMeta,
  projectProgress,
} from "@/lib/projects/format";

const base: ProjectSummary = {
  id: "p",
  name: "שיווק Q1",
  taskCount: 24,
  doneCount: 15,
  activeAgents: 3,
  agentCount: 5,
  people: ["ליאור"],
  mine: true,
};

describe("projectMeta", () => {
  it("matches the design's copy", () => {
    expect(projectMeta(base)).toBe("24 משימות · 3 סוכנים פעילים");
    expect(projectMeta({ ...base, taskCount: 41, activeAgents: 1 })).toBe(
      "41 משימות · 1 סוכן פעיל",
    );
    expect(
      projectMeta({ ...base, taskCount: 18, activeAgents: 0, agentCount: 0 }),
    ).toBe("18 משימות · ללא סוכנים");
  });

  it("handles one task and finished agents", () => {
    expect(projectMeta({ ...base, taskCount: 1, activeAgents: 0 })).toBe(
      "משימה אחת · אין סוכנים פעילים",
    );
  });
});

describe("projectProgress", () => {
  it("is the rounded share of done tasks", () => {
    expect(projectProgress(base)).toBe(63);
    expect(projectProgress({ ...base, taskCount: 0, doneCount: 0 })).toBe(0);
  });
});

describe("project names", () => {
  it("trims and collapses spaces", () => {
    expect(normalizeProjectName("  השקת   מוצר ")).toBe("השקת מוצר");
    expect(normalizeProjectName(null)).toBe("");
  });

  it("needs 1 to PROJECT_NAME_MAX characters", () => {
    expect(isValidProjectName("")).toBe(false);
    expect(isValidProjectName("א")).toBe(true);
    expect(isValidProjectName("א".repeat(PROJECT_NAME_MAX + 1))).toBe(false);
  });
});

describe("matchesFilter", () => {
  it("filters by active agents and ownership", () => {
    const idle = { ...base, activeAgents: 0, mine: false };
    expect(matchesFilter(idle, "all")).toBe(true);
    expect(matchesFilter(idle, "active_agents")).toBe(false);
    expect(matchesFilter(idle, "mine")).toBe(false);
    expect(matchesFilter(base, "active_agents")).toBe(true);
    expect(matchesFilter(base, "mine")).toBe(true);
  });
});
