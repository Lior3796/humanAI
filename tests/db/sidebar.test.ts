/**
 * The sidebar's user and approvals count against the seeded database.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadSidebar, type SidebarData } from "@/db/sidebar";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  yoni: "00000000-0000-4000-8000-000000000003", // SOLID member
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};
const SOLID = "10000000-0000-4000-8000-000000000001";

// SOLID's running top-level agents in the seed, without their sub-agents.
const SOLID_RUNNING = [
  {
    id: "40000000-0000-4000-8000-000000000142",
    name: "סוכן מחקר",
    taskNumber: 142,
  },
  {
    id: "40000000-0000-4000-8000-000000000151",
    name: "סוכן תוכן",
    taskNumber: 151,
  },
];

const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("sidebar data", () => {
  const sql = postgres(url ?? "", { prepare: false, onnotice: () => {} });
  afterAll(() => sql.end());

  /**
   * Loads `asked`'s sidebar as `user`, with the first `pending` of SOLID's
   * approvals pending and the rest approved.
   */
  async function load(pending: number, user: string, asked = user) {
    let result: SidebarData | null | undefined;
    await sql
      .begin(async (tx) => {
        await tx`
          update public.approvals p
          set status = case when o.n <= ${pending}
            then 'pending' else 'approved' end::public.approval_status,
            decided_by = case when o.n > ${pending} then ${USERS.lior}::uuid end,
            decided_at = case when o.n > ${pending} then now() end
          from (
            select id, row_number() over (order by id) as n
            from public.approvals where workspace_id = ${SOLID}
          ) o
          where o.id = p.id`;
        const claims = JSON.stringify({ sub: user, role: "authenticated" });
        await tx`select set_config('request.jwt.claims', ${claims}, true)`;
        await tx`set local role authenticated`;
        result = await loadSidebar(tx, asked);
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
    return result;
  }

  it("shows each user's own name and their workspace's count", async () => {
    expect(await load(3, USERS.lior)).toEqual({
      userName: "ליאור",
      workspaceName: "SOLID",
      activeAgents: SOLID_RUNNING,
      pendingApprovals: 3,
    });
    expect(await load(3, USERS.yoni)).toEqual({
      userName: "יוני",
      workspaceName: "SOLID",
      activeAgents: SOLID_RUNNING,
      pendingApprovals: 3,
    });
    expect((await load(3, USERS.omer))?.userName).toBe("עומר");
  });

  it("counts only pending requests, down to 0", async () => {
    expect((await load(1, USERS.lior))?.pendingApprovals).toBe(1);
    expect((await load(0, USERS.lior))?.pendingApprovals).toBe(0);
  });

  it("shows only the user's own workspace and agents (#49, #50)", async () => {
    const acme = await load(3, USERS.omer);
    expect(acme?.workspaceName).not.toBe("SOLID");
    expect(acme?.activeAgents.map((a) => a.name)).toEqual(["Acme agent"]);
  });

  it("returns null without a workspace, or for another workspace's user", async () => {
    expect(await load(3, USERS.stranger)).toBeNull();
    expect(await load(3, USERS.omer, USERS.lior)).toBeNull();
  });
});
