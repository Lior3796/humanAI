import "server-only";
import { loadProfile, saveProfile, type ProfileData } from "@/db/profile";
import { asUser, currentUser } from "@/lib/db/as-user";
import {
  isLanguage,
  isTheme,
  isValidDisplayName,
  normalizeDisplayName,
  normalizeNotifications,
} from "./prefs";

export type ProfileResult =
  | { status: "ok"; data: ProfileData }
  | { status: "signed_out" }
  | { status: "no_workspace" };

/** The profile screen's data for the signed-in user, read under RLS. */
export async function loadProfileForCurrentUser(): Promise<ProfileResult> {
  const user = await currentUser();
  if (!user) return { status: "signed_out" };
  const data = await asUser(user.id, (tx) =>
    loadProfile(tx, user.id, user.email),
  );
  return data ? { status: "ok", data } : { status: "no_workspace" };
}

export type SaveResult =
  | { status: "ok"; data: ProfileData }
  | { status: "invalid" | "signed_out" | "no_workspace" };

/**
 * Validates a request body and saves it as the signed-in user, then returns
 * the profile as stored.
 */
export async function saveProfileForCurrentUser(
  body: unknown,
): Promise<SaveResult> {
  const input = (body && typeof body === "object" ? body : {}) as Record<
    string,
    unknown
  >;
  const displayName = normalizeDisplayName(input.displayName);
  if (
    !isValidDisplayName(displayName) ||
    !isTheme(input.theme) ||
    !isLanguage(input.language)
  ) {
    return { status: "invalid" };
  }
  const user = await currentUser();
  if (!user) return { status: "signed_out" };

  const data = await asUser(user.id, async (tx) => {
    const before = await loadProfile(tx, user.id, user.email);
    if (!before) return null;
    await saveProfile(tx, user.id, {
      displayName,
      theme: input.theme as "light" | "dark",
      language: input.language as "he" | "en",
      notifications: normalizeNotifications(input.notifications),
    });
    return loadProfile(tx, user.id, user.email);
  });
  return data ? { status: "ok", data } : { status: "no_workspace" };
}
