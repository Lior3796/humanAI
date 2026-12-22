-- Profile (screen 14, issue #19).
--
-- set_my_display_name: the signed-in user renames themselves in every
-- workspace they belong to. Members may not update their own `members` row
-- under RLS (only admins may, so nobody can raise their own role); this
-- SECURITY DEFINER function changes only `display_name`, and only on the
-- caller's own rows.
create or replace function public.set_my_display_name(new_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := btrim(regexp_replace(coalesce(new_name, ''), '\s+', ' ', 'g'));
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if char_length(clean) < 1 or char_length(clean) > 80 then
    raise exception 'invalid display name' using errcode = '22023';
  end if;

  update public.members
  set display_name = clean
  where user_id = (select auth.uid());
end;
$$;

revoke all on function public.set_my_display_name(text) from public, anon;
grant execute on function public.set_my_display_name(text) to authenticated;
