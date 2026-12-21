/**
 * Onboarding in the database (issue #6): create_workspace, invitations and
 * accept_invitations, under row level security.
 *
 * Needs the local Supabase database (`pnpm supabase start`) and
 * `DATABASE_URL`; skipped when it is not set. Every test runs in a
 * transaction that is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;

const NEO = "00000000-0000-4000-8000-0000000006a1"; // new user, creates a workspace
const GUEST = "00000000-0000-4000-8000-0000000006a2"; // invited by email
const RONI = "00000000-0000-4000-8000-000000000004"; // SOLID viewer (seed)
const SOLID = "10000000-0000-4000-8000-000000000001";

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("onboarding (create_workspace, invitations)", () => {
  const sql = postgres(url ?? "", { prepare: false, onnotice: () => {} });
  afterAll(() => sql.end());

  /** Adds two users, then runs `fn` inside the transaction and rolls back. */
  async function run(fn: (tx: Tx) => Promise<void>) {
    await sql
      .begin(async (tx) => {
        await tx`insert into auth.users (id, email, aud, role)
                 values (${NEO}, 'neo@example.com', 'authenticated', 'authenticated'),
                        (${GUEST}, 'guest@example.com', 'authenticated', 'authenticated')`;
        await fn(tx);
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
  }

  /** Switches the transaction to `user` (with that email in the JWT), or anon. */
  async function become(tx: Tx, user: string | null, email?: string) {
    await tx`reset role`;
    if (!user) {
      await tx`set local role anon`;
      return;
    }
    const claims = JSON.stringify({ sub: user, role: "authenticated", email });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`set local role authenticated`;
  }

  async function errorOf(tx: Tx, fn: (sp: Tx) => Promise<unknown>) {
    try {
      await tx.savepoint((sp) => fn(sp));
      return null;
    } catch (error) {
      return error as postgres.PostgresError;
    }
  }

  const invites = (list: { email: string; role: string }[]) => sql.json(list);

  it("creates the workspace, the owner row and the invitations at once", async () => {
    await run(async (tx) => {
      await become(tx, NEO, "neo@example.com");
      const [{ id }] = await tx`select public.create_workspace(
        'Neo Co', 'neo-co-test', 'Neo',
        ${invites([
          { email: "Guest@Example.com", role: "admin" },
          { email: "", role: "member" },
          { email: "two@example.com", role: "viewer" },
        ])}) as id`;
      expect(id).toBeTruthy();

      const members = await tx`select user_id, role, display_name
                               from public.members where workspace_id = ${id}`;
      expect(members).toEqual([
        { user_id: NEO, role: "owner", display_name: "Neo" },
      ]);
      const rows = await tx`select email, role from public.invitations
                            where workspace_id = ${id} order by email`;
      expect(rows).toEqual([
        { email: "guest@example.com", role: "admin" },
        { email: "two@example.com", role: "viewer" },
      ]);
    });
  });

  it("an invitee joins with the invited role, once", async () => {
    await run(async (tx) => {
      await become(tx, NEO, "neo@example.com");
      const [{ id }] = await tx`select public.create_workspace(
        'Neo Co', 'neo-co-test', 'Neo',
        ${invites([{ email: "guest@example.com", role: "admin" }])}) as id`;

      await become(tx, GUEST, "guest@example.com");
      // Not a member yet: the invitation is not visible.
      expect(await tx`select 1 from public.invitations`).toHaveLength(0);
      const [{ joined }] =
        await tx`select public.accept_invitations() as joined`;
      expect(joined).toBe(1);
      const [again] = await tx`select public.accept_invitations() as joined`;
      expect(again.joined).toBe(0);

      const me = await tx`select workspace_id, role from public.members
                          where user_id = auth.uid()`;
      expect(me).toEqual([{ workspace_id: id, role: "admin" }]);
      const [inv] = await tx`select accepted_at from public.invitations
                             where workspace_id = ${id}`;
      expect(inv.accepted_at).not.toBeNull();
    });
  });

  it("only admins invite; owner is never an invited role", async () => {
    await run(async (tx) => {
      await become(tx, RONI, "roni@example.com");
      const viewer = await errorOf(
        tx,
        (sp) => sp`insert into public.invitations (workspace_id, email, role)
                   values (${SOLID}, 'x@example.com', 'member')`,
      );
      expect(viewer?.code).toBe("42501");

      await become(tx, NEO, "neo@example.com");
      const owner = await errorOf(
        tx,
        (
          sp,
        ) => sp`select public.create_workspace('Neo Co', 'neo-co-test', 'Neo',
                   ${invites([{ email: "a@example.com", role: "owner" }])})`,
      );
      expect(owner?.code).toBe("23514"); // check violation
    });
  });

  it("anon cannot create a workspace or accept invitations", async () => {
    await run(async (tx) => {
      await become(tx, null);
      const create = await errorOf(
        tx,
        (sp) => sp`select public.create_workspace('x', 'x-test', 'x')`,
      );
      expect(create?.code).toBe("42501");
      const accept = await errorOf(
        tx,
        (sp) => sp`select public.accept_invitations()`,
      );
      expect(accept?.code).toBe("42501");
    });
  });
});
