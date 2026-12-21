import type postgres from "postgres";
import {
  DEFAULT_PREFERENCES,
  isLanguage,
  isTheme,
  normalizeNotifications,
  type Language,
  type Notifications,
  type Preferences,
  type Theme,
} from "@/lib/profile/prefs";

type Sql = postgres.Sql | postgres.TransactionSql;

export type ProfileData = {
  user: {
    email: string;
    displayName: string;
    /** member_role in the first workspace. */
    role: string;
    workspaceName: string;
  };
  preferences: Preferences;
};

/**
 * Loads the profile screen (14) for one user: their name, role and workspace
 * from their first membership, their email (from the session), and their preferences (defaults
 * when they have none saved). Returns null when the user has no workspace.
 */
export async function loadProfile(
  sql: Sql,
  userId: string,
  email: string,
): Promise<ProfileData | null> {
  const [me] = await sql<
    {
      displayName: string;
      role: string;
      workspaceName: string;
      theme: string | null;
      language: string | null;
      notifications: unknown;
    }[]
  >`
    select
      m.display_name as "displayName",
      m.role::text as role,
      w.name as "workspaceName",
      p.theme,
      p.language,
      p.notifications
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
    left join public.user_preferences p on p.user_id = m.user_id
    where m.user_id = ${userId}
    order by m.created_at, m.id
    limit 1
  `;
  if (!me) return null;
  return {
    user: {
      email,
      displayName: me.displayName,
      role: me.role,
      workspaceName: me.workspaceName,
    },
    preferences: {
      theme: isTheme(me.theme) ? me.theme : DEFAULT_PREFERENCES.theme,
      language: isLanguage(me.language)
        ? me.language
        : DEFAULT_PREFERENCES.language,
      notifications: normalizeNotifications(me.notifications),
    },
  };
}

export type ProfileUpdate = {
  displayName: string;
  theme: Theme;
  language: Language;
  notifications: Notifications;
};

/**
 * Saves the profile: renames the user in all their workspaces (through
 * `public.set_my_display_name`, the only way a member may change their own
 * row) and upserts their preferences. Runs under RLS as the user.
 */
export async function saveProfile(
  sql: Sql,
  userId: string,
  update: ProfileUpdate,
): Promise<void> {
  await sql`select public.set_my_display_name(${update.displayName})`;
  await sql`
    insert into public.user_preferences (user_id, theme, language, notifications, updated_at)
    values (
      ${userId},
      ${update.theme},
      ${update.language},
      ${sql.json(update.notifications)},
      now()
    )
    on conflict (user_id) do update set
      theme = excluded.theme,
      language = excluded.language,
      notifications = excluded.notifications,
      updated_at = excluded.updated_at
  `;
}
