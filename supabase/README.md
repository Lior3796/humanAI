# Supabase (local)

The database schema lives in `db/schema.ts` (Drizzle). Its migrations, plus the RLS helper functions, are in `supabase/migrations/`, and the demo data is in `supabase/seed.sql`.

Needs Docker Desktop running.

| Command            | What it does                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `pnpm db:start`    | Start the local stack (API 54321, Postgres 54322, Studio 54323, Mailpit 54324), apply migrations and seed |
| `pnpm db:reset`    | Recreate the database from scratch: migrations + seed                                                     |
| `pnpm db:generate` | After changing `db/schema.ts`, write a new migration                                                      |
| `pnpm db:board`    | Print the seeded "שיווק Q1" board (compare with `design/screenshots/05-board-kanban.png`)                 |
| `pnpm test:db`     | RLS isolation tests; needs `DATABASE_URL` (see `.env.example`)                                            |
| `pnpm db:stop`     | Stop the stack                                                                                            |

Demo users (magic link via Mailpit at http://127.0.0.1:54324, or password `password123`): `lior@example.com` (owner), `dana@example.com` (admin), `yoni@example.com` (member), `roni@example.com` (viewer) in workspace SOLID, and `omer@acme.example.com` (owner) in workspace Acme.

## Row level security

Every table has RLS. Policies call `SECURITY DEFINER` helpers in the `private` schema: `is_workspace_member` (read), `can_write` (owner/admin/member), `is_workspace_admin`, `is_workspace_owner`, and `can_bootstrap_workspace` (the creator of a new workspace may add themselves as its first owner). A signed-in user can always read their own `members` rows. Child rows reference their parent with a composite `(id, workspace_id)` foreign key, so they cannot point into another workspace.
