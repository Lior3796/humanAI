/** Theme, language and notification settings of one user (screen 14). */

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const LANGUAGES = ["he", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The rows of the notifications table, in the design's order. */
export const NOTIFICATION_EVENTS = [
  { id: "task_assigned", label: "הוקצתה לי משימה" },
  { id: "approval_requested", label: "סוכן מחכה לאישור שלי" },
  { id: "agent_failed", label: "סוכן נכשל או נעצר" },
  { id: "over_budget", label: "סוכן חרג מתקציב" },
  { id: "daily_digest", label: "סיכום יומי" },
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number]["id"];

export type Channels = { app: boolean; email: boolean };
export type Notifications = Record<NotificationEvent, Channels>;

export type Preferences = {
  theme: Theme;
  language: Language;
  notifications: Notifications;
};

/** Defaults: the checkboxes as they are ticked in design/screens/14-profile.html. */
export const DEFAULT_NOTIFICATIONS: Notifications = {
  task_assigned: { app: true, email: true },
  approval_requested: { app: true, email: true },
  agent_failed: { app: true, email: true },
  over_budget: { app: true, email: false },
  daily_digest: { app: false, email: true },
};

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "light",
  language: "he",
  notifications: DEFAULT_NOTIFICATIONS,
};

/** The cookie the root layout's script reads to set `data-theme` before paint. */
export const THEME_COOKIE = "humanai-theme";

export function isTheme(value: unknown): value is Theme {
  return THEMES.includes(value as Theme);
}

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

/**
 * Fills missing or malformed events with the defaults and drops unknown keys,
 * so stored JSON and request bodies always have the full shape.
 */
export function normalizeNotifications(value: unknown): Notifications {
  const input =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const out = {} as Notifications;
  for (const { id } of NOTIFICATION_EVENTS) {
    const row = input[id] as Partial<Channels> | undefined;
    const fallback = DEFAULT_NOTIFICATIONS[id];
    out[id] = {
      app: typeof row?.app === "boolean" ? row.app : fallback.app,
      email: typeof row?.email === "boolean" ? row.email : fallback.email,
    };
  }
  return out;
}

/** The longest display name we accept (the DB function checks it too). */
export const DISPLAY_NAME_MAX = 80;

export function normalizeDisplayName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function isValidDisplayName(name: string): boolean {
  return name.length > 0 && name.length <= DISPLAY_NAME_MAX;
}

export const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};
