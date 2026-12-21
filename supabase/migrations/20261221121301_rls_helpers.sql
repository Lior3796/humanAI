-- RLS helper functions, used by the policies in the next migration.
--
-- They live in a `private` schema that the Data API does not expose, and run
-- as SECURITY DEFINER so a policy on `members` can read `members` without
-- recursing into its own policy. PL/pgSQL bodies are checked at call time,
-- so the tables they read can be created by the next migration.

create schema if not exists private;
--> statement-breakpoint
grant usage on schema private to authenticated, service_role;
--> statement-breakpoint
create or replace function private.workspace_role(ws uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (
    select m.role::text
    from public.members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
  );
end;
$$;
--> statement-breakpoint
create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.workspace_role(ws) is not null;
$$;
--> statement-breakpoint
create or replace function private.can_write(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.workspace_role(ws) in ('owner', 'admin', 'member'), false);
$$;
--> statement-breakpoint
create or replace function private.is_workspace_admin(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.workspace_role(ws) in ('owner', 'admin'), false);
$$;
--> statement-breakpoint
create or replace function private.is_workspace_owner(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.workspace_role(ws) = 'owner', false);
$$;
--> statement-breakpoint
-- The user who created a workspace may add themselves as its first owner.
create or replace function private.can_bootstrap_workspace(ws uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1 from public.workspaces w
    where w.id = ws and w.created_by = (select auth.uid())
  ) and not exists (
    select 1 from public.members m where m.workspace_id = ws
  );
end;
$$;
--> statement-breakpoint
revoke all on all functions in schema private from public, anon;
--> statement-breakpoint
grant execute on all functions in schema private to authenticated, service_role;
