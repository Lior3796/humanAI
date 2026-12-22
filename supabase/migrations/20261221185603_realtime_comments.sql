-- Task comments in real time (screen 07, issue #11).
--
-- Supabase Realtime sends row changes of tables in the `supabase_realtime`
-- publication. Row level security still applies: a client only receives
-- comments of workspaces it is a member of.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comments'
  ) then
    alter publication supabase_realtime add table public.comments;
  end if;
end
$$;
