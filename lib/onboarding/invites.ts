import { isValidEmail, normalizeEmail } from "@/lib/auth/email";

/** Roles an invitee can get on screen 02 (the owner is the creator). */
export const INVITE_ROLES = [
  { value: "admin", label: "Admin" },
  { value: "member", label: "Member" },
  { value: "viewer", label: "Viewer" },
] as const;

export type InviteRole = (typeof INVITE_ROLES)[number]["value"];
export type Invite = { email: string; role: InviteRole };

export const WORKSPACE_NAME_MAX = 60;

export function isInviteRole(value: unknown): value is InviteRole {
  return INVITE_ROLES.some((r) => r.value === value);
}

/** Trimmed, single-spaced workspace name. */
export function normalizeWorkspaceName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function isValidWorkspaceName(name: string): boolean {
  return name.length > 0 && name.length <= WORKSPACE_NAME_MAX;
}

export type ParsedInvites = {
  invites: Invite[];
  /** Row indexes whose email is filled in but not valid. */
  invalidRows: number[];
};

/**
 * Pairs the `email` and `role` fields of the invite rows. Empty rows are
 * skipped, emails are lower-cased, duplicates and the inviter's own address
 * are dropped, and an unknown role falls back to `member`.
 */
export function parseInvites(
  emails: unknown[],
  roles: unknown[],
  ownEmail?: string | null,
): ParsedInvites {
  const own = ownEmail?.toLowerCase();
  const seen = new Set<string>();
  const invites: Invite[] = [];
  const invalidRows: number[] = [];

  emails.forEach((raw, index) => {
    const email = normalizeEmail(raw).toLowerCase();
    if (!email) return;
    if (!isValidEmail(email)) {
      invalidRows.push(index);
      return;
    }
    if (email === own || seen.has(email)) return;
    seen.add(email);
    const role = roles[index];
    invites.push({ email, role: isInviteRole(role) ? role : "member" });
  });

  return { invites, invalidRows };
}

/**
 * URL slug for a workspace: ASCII letters and digits from the name plus a
 * random suffix, so Hebrew names and repeated names still get a unique slug.
 */
export function workspaceSlug(name: string, suffix: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return `${base || "workspace"}-${suffix}`;
}

/** The name shown for the owner: their profile name, else the email's local part. */
export function ownerDisplayName(
  email: string | null | undefined,
  metadata?: Record<string, unknown> | null,
): string {
  for (const key of ["full_name", "name"]) {
    const value = metadata?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return email?.split("@")[0] || "Owner";
}
