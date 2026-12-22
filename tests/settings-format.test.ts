import { describe, expect, it } from "vitest";
import {
  formatMonthly,
  formatRun,
  maskKey,
  parseSettings,
  parseUsd,
} from "@/lib/settings/format";

describe("money fields", () => {
  it("formats like the design", () => {
    expect(formatMonthly(500)).toBe("$500");
    expect(formatMonthly(512.5)).toBe("$512.50");
    expect(formatRun(5)).toBe("$5.00");
  });

  it("parses dollars with or without $ and commas", () => {
    expect(parseUsd("$500")).toBe(500);
    expect(parseUsd(" $1,200.50 ")).toBe(1200.5);
    expect(parseUsd("5")).toBe(5);
    expect(parseUsd(3)).toBe(3);
    expect(parseUsd("abc")).toBeNaN();
    expect(parseUsd("1.234")).toBeNaN();
    expect(parseUsd(null)).toBeNaN();
  });
});

describe("parseSettings", () => {
  const ok = {
    monthlyBudgetUsd: "$500",
    maxRunBudgetUsd: "$5.00",
    maxAgentDepth: "3",
  };

  it("accepts the design's values", () => {
    expect(parseSettings({ ...ok, roles: [] })).toEqual({
      ok: true,
      input: {
        monthlyBudgetUsd: 500,
        maxRunBudgetUsd: 5,
        maxAgentDepth: 3,
        roles: [],
      },
    });
  });

  it("explains each bad field", () => {
    const r = parseSettings({
      monthlyBudgetUsd: "x",
      maxRunBudgetUsd: "0",
      maxAgentDepth: "2.5",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(["depth", "monthly", "run"]);
  });

  it("keeps a run under the monthly budget", () => {
    const r = parseSettings({ ...ok, maxRunBudgetUsd: "$600" });
    expect(r).toEqual({
      ok: false,
      errors: { run: "לא יותר מהתקציב החודשי." },
    });
  });

  it("never lets a role change make an owner", () => {
    const r = parseSettings({ ...ok, roles: [{ userId: "u", role: "owner" }] });
    expect(r).toMatchObject({ ok: false, errors: { roles: "invalid" } });
  });
});

describe("maskKey", () => {
  it("shows only the last four characters", () => {
    expect(maskKey("sk-or-v1-abcdef4f2a")).toBe("sk-or-••••••••4f2a");
    expect(maskKey("plainsecret")).toBe("••••••••cret");
    expect(maskKey(undefined)).toBeNull();
    expect(maskKey("  ")).toBeNull();
  });
});
