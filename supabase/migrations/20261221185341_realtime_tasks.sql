-- Kanban board realtime (screen 05, issue #9).
--
-- Board pages subscribe to postgres_changes on public.tasks so a move in one
-- tab shows in another. Realtime only sends rows the subscriber may select
-- (row level security still applies). `replica identity full` lets updates and
-- deletes carry the old row, so filters on project_id also match them.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'
  ) then
    alter publication supabase_realtime add table public.tasks;
  end if;
end
$$;

alter table public.tasks replica identity full;
