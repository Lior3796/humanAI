import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTIFICATIONS,
  DISPLAY_NAME_MAX,
  isLanguage,
  isTheme,
  isValidDisplayName,
  normalizeDisplayName,
  normalizeNotifications,
  THEME_COOKIE,
} from "@/lib/profile/prefs";
import { THEME_INIT_SCRIPT } from "@/lib/profile/theme";

describe("normalizeNotifications", () => {
  it("fills gaps with the defaults and drops unknown keys", () => {
    expect(normalizeNotifications(null)).toEqual(DEFAULT_NOTIFICATIONS);
    expect(
      normalizeNotifications({
        daily_digest: { app: true },
        over_budget: { app: "yes", email: true },
        unknown: { app: true, email: true },
      }),
    ).toEqual({
      ...DEFAULT_NOTIFICATIONS,
      daily_digest: { app: true, email: true },
      over_budget: { app: true, email: true },
    });
  });

  it("defaults match the design's checkboxes", () => {
    expect(DEFAULT_NOTIFICATIONS.over_budget).toEqual({
      app: true,
      email: false,
    });
    expect(DEFAULT_NOTIFICATIONS.daily_digest).toEqual({
      app: false,
      email: true,
    });
  });
});

describe("validation", () => {
  it("themes and languages", () => {
    expect(isTheme("dark")).toBe(true);
    expect(isTheme("blue")).toBe(false);
    expect(isLanguage("en")).toBe(true);
    expect(isLanguage("fr")).toBe(false);
  });

  it("display names", () => {
    expect(normalizeDisplayName("  דנה   לוי ")).toBe("דנה לוי");
    expect(isValidDisplayName("")).toBe(false);
    expect(isValidDisplayName("א".repeat(DISPLAY_NAME_MAX + 1))).toBe(false);
  });
});

describe("THEME_INIT_SCRIPT", () => {
  function run(cookie: string) {
    const attrs: Record<string, string> = {};
    const document = {
      cookie,
      documentElement: {
        setAttribute: (k: string, v: string) => (attrs[k] = v),
      },
    };
    new Function("document", THEME_INIT_SCRIPT)(document);
    return attrs["data-theme"];
  }

  it("sets data-theme=dark only for the dark cookie", () => {
    expect(run(`a=1; ${THEME_COOKIE}=dark`)).toBe("dark");
    expect(run(`${THEME_COOKIE}=light`)).toBeUndefined();
    expect(run("")).toBeUndefined();
  });
});
