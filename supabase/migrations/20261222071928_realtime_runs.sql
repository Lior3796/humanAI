-- Live agent run (screen 09, issue #14).
--
-- The run page subscribes to postgres_changes on public.run_steps (new log
-- lines) and public.agent_runs (status, cost and tokens of the run and its
-- sub-agent runs). Realtime only sends rows the subscriber may select, so row
-- level security still applies.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'run_steps'
  ) then
    alter publication supabase_realtime add table public.run_steps;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'agent_runs'
  ) then
    alter publication supabase_realtime add table public.agent_runs;
  end if;
end
$$;
