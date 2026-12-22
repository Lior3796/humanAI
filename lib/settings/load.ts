import "server-only";
import {
  inviteMember,
  loadSettings,
  updateSettings,
  type SettingsData,
  type SettingsInvitation,
} from "@/db/settings";
import { isValidEmail, normalizeEmail } from "@/lib/auth/email";
import { asUser, currentUserId } from "@/lib/db/as-user";
import { sendInviteEmails } from "@/lib/onboarding/send-invites";
import { siteOrigin } from "@/lib/site-origin";
import { isAssignableRole, maskKey, parseSettings } from "./format";

/** What the screen gets: the stored settings plus the masked OpenRouter key. */
export type SettingsView = SettingsData & {
  /** "sk-or-••••••••4f2a", or null when OPENROUTER_API_KEY is not set. */
  openRouterKey: string | null;
};

export type SettingsResult =
  | { status: "ok"; data: SettingsView }
  | { status: "signed_out" }
  | { status: "no_workspace" };

const withKey = (data: SettingsData): SettingsView => ({
  ...data,
  openRouterKey: maskKey(process.env.OPENROUTER_API_KEY),
});

/** The settings for the signed-in user, read under RLS. */
export async function loadSettingsForCurrentUser(): Promise<SettingsResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) => loadSettings(tx, userId));
  return data
    ? { status: "ok", data: withKey(data) }
    : { status: "no_workspace" };
}

export type SaveResult =
  | { status: "ok"; data: SettingsView }
  | { status: "invalid"; errors: Record<string, string> }
  | {
      status: "signed_out" | "no_workspace" | "forbidden" | "owner_locked";
    };

/** Saves budgets and role changes as the signed-in user, under RLS. */
export async function saveSettingsForCurrentUser(
  body: unknown,
): Promise<SaveResult> {
  const parsed = parseSettings((body ?? {}) as Record<string, unknown>);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const result = await asUser(userId, (tx) =>
    updateSettings(tx, userId, parsed.input),
  );
  return result.status === "ok"
    ? { status: "ok", data: withKey(result.data) }
    : result;
}

export type InviteSaveResult =
  | { status: "ok"; invitation: SettingsInvitation; emailed: boolean }
  | {
      status:
        | "invalid_email"
        | "signed_out"
        | "no_workspace"
        | "forbidden"
        | "already_member";
    };

/** Saves an invitation under RLS, then emails the sign-in link (best effort). */
export async function inviteForCurrentUser(
  body: unknown,
): Promise<InviteSaveResult> {
  const b = (body ?? {}) as { email?: unknown; role?: unknown };
  const email = normalizeEmail(b.email).toLowerCase();
  if (!isValidEmail(email)) return { status: "invalid_email" };
  const role = isAssignableRole(b.role) ? b.role : "member";
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };

  const result = await asUser(userId, (tx) =>
    inviteMember(tx, userId, email, role),
  );
  if (result.status !== "ok") return result;
  const failed = await sendInviteEmails([email], await siteOrigin());
  return { ...result, emailed: failed.length === 0 };
}
