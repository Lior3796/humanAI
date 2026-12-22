import { describe, expect, it } from "vitest";
import {
  budgetShare,
  formatRunUsd,
  formatStepTime,
  formatTokens,
  isLive,
  logCaption,
  runChip,
} from "@/lib/runs/format";

describe("run formatting", () => {
  it("shows step times in the team's time zone", () => {
    // 07:14:02 UTC is 09:14:02 in Israel in winter.
    expect(formatStepTime(Date.parse("2026-12-21T07:14:02Z"))).toBe("09:14:02");
  });

  it("formats money, tokens and the budget share", () => {
    expect(formatRunUsd(0.84)).toBe("$0.84");
    expect(formatRunUsd(3)).toBe("$3.00");
    expect(formatTokens(48210)).toBe("48,210");
    expect(budgetShare(0.84, 3)).toBeCloseTo(28);
    expect(budgetShare(5, 3)).toBe(100);
    expect(budgetShare(1, 0)).toBe(0);
  });

  it("knows live runs and their chips", () => {
    expect(isLive("running")).toBe(true);
    expect(isLive("awaiting_approval")).toBe(true);
    expect(isLive("succeeded")).toBe(false);
    expect(runChip("running")).toEqual({ label: "רץ", ai: true });
    expect(runChip("succeeded")).toEqual({ label: "הושלם", ai: false });
    expect(runChip("stopped").label).toBe("נעצר");
  });

  it("captions the log", () => {
    expect(logCaption(14, "running", null)).toBe("14 צעדים · מתעדכן בזמן אמת");
    expect(logCaption(1, "awaiting_approval", null)).toBe(
      "צעד אחד · ממתין לאישור",
    );
    expect(logCaption(5, "stopped", "budget_exhausted")).toBe(
      "5 צעדים · נעצר: התקציב נגמר",
    );
    expect(logCaption(5, "succeeded", null)).toBe("5 צעדים · הסתיים");
  });
});
