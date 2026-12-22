/**
 * Workspace settings (screen 13) against the seeded database: reading,
 * saving budgets and roles, inviting, and who may do it.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { inviteMember, loadSettings, updateSettings } from "@/db/settings";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  dana: "00000000-0000-4000-8000-000000000002", // SOLID admin
  yoni: "00000000-0000-4000-8000-000000000003", // SOLID member
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};
const SOLID = "10000000-0000-4000-8000-000000000001";

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

const budgets = {
  monthlyBudgetUsd: 750,
  maxRunBudgetUsd: 4.5,
  maxAgentDepth: 2,
};

describe.skipIf(!url)("settings data", () => {
  const sql = postgres(url ?? "", { prepare: false, onnotice: () => {} });
  afterAll(() => sql.end());

  async function as<T>(user: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    let result: T | undefined;
    await sql
      .begin(async (tx) => {
        const claims = JSON.stringify({ sub: user, role: "authenticated" });
        await tx`select set_config('request.jwt.claims', ${claims}, true)`;
        await tx`set local role authenticated`;
        result = await fn(tx);
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
    return result as T;
  }

  it("ליאור reads SOLID's budgets and members, owner first", async () => {
    const d = await as(USERS.lior, (tx) => loadSettings(tx, USERS.lior));
    expect(d).toMatchObject({
      workspace: {
        name: "SOLID",
        monthlyBudgetUsd: 500,
        maxRunBudgetUsd: 3,
        maxAgentDepth: 3,
      },
      myRole: "owner",
      canEdit: true,
    });
    expect(d?.members.map((m) => [m.displayName, m.role])).toEqual([
      ["ליאור", "owner"],
      ["דנה", "admin"],
      ["יוני", "member"],
      ["רוני", "viewer"],
    ]);
  });

  it("members and viewers read but cannot edit; strangers get null", async () => {
    const yoni = await as(USERS.yoni, (tx) => loadSettings(tx, USERS.yoni));
    expect(yoni).toMatchObject({ myRole: "member", canEdit: false });
    const roni = await as(USERS.roni, (tx) => loadSettings(tx, USERS.roni));
    expect(roni?.canEdit).toBe(false);
    const omer = await as(USERS.omer, (tx) => loadSettings(tx, USERS.omer));
    expect(omer?.members.map((m) => m.displayName)).toEqual(["עומר"]);
    expect(
      await as(USERS.stranger, (tx) => loadSettings(tx, USERS.stranger)),
    ).toBeNull();
  });

  it("an admin saves budgets and changes a role", async () => {
    const result = await as(USERS.dana, (tx) =>
      updateSettings(tx, USERS.dana, {
        ...budgets,
        roles: [{ userId: USERS.yoni, role: "viewer" }],
      }),
    );
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.data.workspace).toEqual({ name: "SOLID", ...budgets });
    expect(result.data.members.find((m) => m.userId === USERS.yoni)?.role).toBe(
      "viewer",
    );
  });

  it("nobody changes the owner's role", async () => {
    const result = await as(USERS.dana, (tx) =>
      updateSettings(tx, USERS.dana, {
        ...budgets,
        roles: [{ userId: USERS.lior, role: "member" }],
      }),
    );
    expect(result).toEqual({ status: "owner_locked" });
  });

  it("members and viewers are refused, by the app and by RLS", async () => {
    for (const user of [USERS.yoni, USERS.roni]) {
      const result = await as(user, (tx) =>
        updateSettings(tx, user, { ...budgets, roles: [] }),
      );
      expect(result).toEqual({ status: "forbidden" });
    }

    // Straight to the database: RLS lets the update match no rows.
    const changed = await as(USERS.yoni, async (tx) => {
      const ws = await tx`
        update public.workspaces set monthly_budget_usd = 1 where id = ${SOLID}`;
      const members = await tx`
        update public.members set role = 'admin'
        where workspace_id = ${SOLID} and user_id = ${USERS.yoni}`;
      return [ws.count, members.count];
    });
    expect(changed).toEqual([0, 0]);

    await expect(
      as(
        USERS.yoni,
        (tx) =>
          tx`insert into public.invitations (workspace_id, email, role)
             values (${SOLID}, 'x@example.com', 'member')`,
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("an owner invites someone; a pending invite gets the new role", async () => {
    const [first, again, list] = await as(USERS.lior, async (tx) => {
      const a = await inviteMember(tx, USERS.lior, "new@example.com", "member");
      const b = await inviteMember(tx, USERS.lior, "new@example.com", "admin");
      return [a, b, await loadSettings(tx, USERS.lior)] as const;
    });
    expect(first).toEqual({
      status: "ok",
      invitation: { email: "new@example.com", role: "member" },
    });
    expect(again).toEqual({
      status: "ok",
      invitation: { email: "new@example.com", role: "admin" },
    });
    expect(list?.invitations).toContainEqual({
      email: "new@example.com",
      role: "admin",
    });
  });

  it("members cannot invite", async () => {
    const result = await as(USERS.yoni, (tx) =>
      inviteMember(tx, USERS.yoni, "x@example.com", "member"),
    );
    expect(result).toEqual({ status: "forbidden" });
  });
});
