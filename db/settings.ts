import type postgres from "postgres";

import type { Member } from "./schema";

type Sql = postgres.Sql | postgres.TransactionSql;

export type Role = Member["role"];

export type SettingsMember = {
  userId: string;
  displayName: string;
  role: Role;
};

export type SettingsInvitation = { email: string; role: Role };

export type SettingsData = {
  workspace: {
    name: string;
    monthlyBudgetUsd: number;
    maxRunBudgetUsd: number;
    maxAgentDepth: number;
  };
  /** The signed-in user's role in the workspace. */
  myRole: Role;
  /** Owners and admins change settings; RLS enforces the same rule. */
  canEdit: boolean;
  /** Owner first, then admin, member, viewer; by join date inside a role. */
  members: SettingsMember[];
  /** Invitations not accepted yet, oldest first. */
  invitations: SettingsInvitation[];
};

/** A role change from the members table. The owner's row cannot change. */
export type RoleChange = { userId: string; role: Exclude<Role, "owner"> };

export type SettingsInput = {
  monthlyBudgetUsd: number;
  maxRunBudgetUsd: number;
  maxAgentDepth: number;
  roles: RoleChange[];
};

type Me = { workspaceId: string; role: Role };

async function firstMembership(
  sql: Sql,
  userId: string,
): Promise<Me | undefined> {
  const [me] = await sql<Me[]>`
    select workspace_id as "workspaceId", role
    from public.members
    where user_id = ${userId}
    order by created_at, id
    limit 1
  `;
  return me;
}

const canEdit = (role: Role) => role === "owner" || role === "admin";

/**
 * Loads the settings screen (13) for the user's first workspace, or null when
 * the user has no workspace. Runs under the connection's role, so with RLS
 * (see `lib/db/as-user.ts`) it reads only the user's own workspace.
 */
export async function loadSettings(
  sql: Sql,
  userId: string,
): Promise<SettingsData | null> {
  const me = await firstMembership(sql, userId);
  if (!me) return null;
  const ws = me.workspaceId;

  const [[workspace], members, invitations] = await Promise.all([
    sql<SettingsData["workspace"][]>`
      select
        name,
        monthly_budget_usd::float8 as "monthlyBudgetUsd",
        max_run_budget_usd::float8 as "maxRunBudgetUsd",
        max_agent_depth as "maxAgentDepth"
      from public.workspaces
      where id = ${ws}
    `,
    sql<SettingsMember[]>`
      select user_id as "userId", display_name as "displayName", role
      from public.members
      where workspace_id = ${ws}
      order by
        array_position(array['owner', 'admin', 'member', 'viewer']::public.member_role[], role),
        created_at, id
    `,
    sql<SettingsInvitation[]>`
      select email, role
      from public.invitations
      where workspace_id = ${ws} and accepted_at is null
      order by created_at, email
    `,
  ]);

  return {
    workspace: workspace!,
    myRole: me.role,
    canEdit: canEdit(me.role),
    members: [...members],
    invitations: [...invitations],
  };
}

export type UpdateResult =
  | { status: "ok"; data: SettingsData }
  | { status: "no_workspace" | "forbidden" | "owner_locked" };

/**
 * Saves budgets and role changes. Only owners and admins may (RLS refuses
 * the updates for anyone else). The owner's role cannot be changed here and
 * nobody can be made owner.
 */
export async function updateSettings(
  sql: Sql,
  userId: string,
  input: SettingsInput,
): Promise<UpdateResult> {
  const me = await firstMembership(sql, userId);
  if (!me) return { status: "no_workspace" };
  if (!canEdit(me.role)) return { status: "forbidden" };
  const ws = me.workspaceId;

  await sql`
    update public.workspaces set
      monthly_budget_usd = ${input.monthlyBudgetUsd},
      max_run_budget_usd = ${input.maxRunBudgetUsd},
      max_agent_depth = ${input.maxAgentDepth}
    where id = ${ws}
  `;

  for (const change of input.roles) {
    const [row] = await sql<{ role: Role }[]>`
      select role from public.members
      where workspace_id = ${ws} and user_id = ${change.userId}
    `;
    if (!row || row.role === change.role) continue;
    if (row.role === "owner") return { status: "owner_locked" };
    await sql`
      update public.members set role = ${change.role}
      where workspace_id = ${ws} and user_id = ${change.userId}
    `;
  }

  const data = await loadSettings(sql, userId);
  return data ? { status: "ok", data } : { status: "no_workspace" };
}

export type InviteResult =
  | { status: "ok"; invitation: SettingsInvitation }
  | { status: "no_workspace" | "forbidden" | "already_member" };

/** Invites `email` to the user's workspace (or updates the pending invite's role). */
export async function inviteMember(
  sql: Sql,
  userId: string,
  email: string,
  role: Exclude<Role, "owner">,
): Promise<InviteResult> {
  const me = await firstMembership(sql, userId);
  if (!me) return { status: "no_workspace" };
  if (!canEdit(me.role)) return { status: "forbidden" };

  // An accepted invitation means the person already joined: leave it alone.
  const [invitation] = await sql<SettingsInvitation[]>`
    insert into public.invitations (workspace_id, email, role, invited_by)
    values (${me.workspaceId}, ${email}, ${role}, ${userId})
    on conflict (workspace_id, email)
      do update set role = excluded.role
      where public.invitations.accepted_at is null
    returning email, role
  `;
  return invitation
    ? { status: "ok", invitation }
    : { status: "already_member" };
}
