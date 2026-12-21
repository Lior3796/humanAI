-- Onboarding (screen 02, issue #6).
--
-- create_workspace: the signed-in user creates a workspace, becomes its owner
-- and invites people by email, in one transaction. SECURITY INVOKER, so every
-- insert still goes through row level security (the creator bootstraps the
-- first owner row, then the owner may add invitations).
create or replace function public.create_workspace(
  ws_name text,
  ws_slug text,
  owner_name text,
  invites jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ws_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into public.workspaces (name, slug)
  values (ws_name, ws_slug)
  returning id into ws_id;

  insert into public.members (workspace_id, user_id, role, display_name)
  values (ws_id, (select auth.uid()), 'owner', owner_name);

  insert into public.invitations (workspace_id, email, role)
  select ws_id, lower(i.email), i.role::public.member_role
  from jsonb_to_recordset(coalesce(invites, '[]'::jsonb)) as i(email text, role text)
  where i.email is not null and i.email <> ''
  on conflict (workspace_id, email) do nothing;

  return ws_id;
end;
$$;
--> statement-breakpoint
-- accept_invitations: turns the signed-in user's open invitations (matched on
-- the verified email in their JWT) into members rows. SECURITY DEFINER because
-- an invitee is not an admin of the workspace and cannot insert the row under
-- RLS. Returns how many workspaces the user joined.
create or replace function public.accept_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  mail text := lower((select auth.jwt()) ->> 'email');
  joined integer;
begin
  if uid is null or mail is null or mail = '' then
    return 0;
  end if;

  insert into public.members (workspace_id, user_id, role, display_name)
  select i.workspace_id, uid, i.role, split_part(mail, '@', 1)
  from public.invitations i
  where i.email = mail and i.accepted_at is null
  on conflict (workspace_id, user_id) do nothing;
  get diagnostics joined = row_count;

  update public.invitations
  set accepted_at = now()
  where email = mail and accepted_at is null;

  return joined;
end;
$$;
--> statement-breakpoint
revoke all on function public.create_workspace(text, text, text, jsonb) from public, anon;
--> statement-breakpoint
grant execute on function public.create_workspace(text, text, text, jsonb) to authenticated;
--> statement-breakpoint
revoke all on function public.accept_invitations() from public, anon;
--> statement-breakpoint
grant execute on function public.accept_invitations() to authenticated;
