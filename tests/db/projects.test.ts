/**
 * The projects list and project creation (screen 04) against the seeded
 * database.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { createProject, loadProjects } from "@/db/projects";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};
const SOLID = "10000000-0000-4000-8000-000000000001";

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("projects data", () => {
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

  it("ליאור sees SOLID's five projects with their numbers", async () => {
    const d = await as(USERS.lior, (tx) => loadProjects(tx, USERS.lior));
    expect(d).not.toBeNull();
    if (!d) return;

    expect(d.workspace.name).toBe("SOLID");
    expect(d.canCreate).toBe(true);
    expect(d.projects.map((p) => p.name)).toEqual([
      "שיווק Q1",
      "אתר חדש",
      "מכירות",
      "תפעול",
      "גיוס",
    ]);
    // שיווק Q1: 10 top-level tasks (sub-tasks of #142 excluded), 2 done;
    // 4 unfinished top-level agents (142, 151 running, 147 awaiting, 155 idle).
    expect(d.projects[0]).toMatchObject({
      taskCount: 10,
      doneCount: 2,
      activeAgents: 4,
      agentCount: 9,
      people: ["ליאור", "דנה", "יוני"],
      mine: true,
    });
    expect(d.projects[1]).toMatchObject({
      name: "אתר חדש",
      taskCount: 1,
      activeAgents: 1,
    });
    // Created by דנה, nothing assigned to ליאור.
    expect(d.projects[2]).toMatchObject({ name: "מכירות", mine: false });
  });

  it("never shows another workspace's projects", async () => {
    const solid = await as(USERS.lior, (tx) => loadProjects(tx, USERS.lior));
    expect(solid?.projects.some((p) => p.name === "Acme launch")).toBe(false);
    const acme = await as(USERS.omer, (tx) => loadProjects(tx, USERS.omer));
    expect(acme?.projects.map((p) => p.name)).toEqual(["Acme launch"]);
  });

  it("returns null for a user with no workspace", async () => {
    const d = await as(USERS.stranger, (tx) =>
      loadProjects(tx, USERS.stranger),
    );
    expect(d).toBeNull();
  });

  it("a new project appears at the end of the list", async () => {
    const after = await as(USERS.lior, async (tx) => {
      const created = await createProject(tx, USERS.lior, "השקת מוצר");
      expect(created).toMatchObject({
        status: "ok",
        project: {
          name: "השקת מוצר",
          taskCount: 0,
          agentCount: 0,
          people: ["ליאור"],
          mine: true,
        },
      });
      return loadProjects(tx, USERS.lior);
    });
    expect(after?.projects.at(-1)?.name).toBe("השקת מוצר");
    expect(after?.projects).toHaveLength(6);
  });

  it("viewers cannot create projects, in the app or past it", async () => {
    const d = await as(USERS.roni, (tx) => loadProjects(tx, USERS.roni));
    expect(d?.canCreate).toBe(false);

    const created = await as(USERS.roni, (tx) =>
      createProject(tx, USERS.roni, "לא אמור לעבוד"),
    );
    expect(created).toEqual({ status: "forbidden" });

    // RLS refuses the insert even without the app's role check.
    await expect(
      as(
        USERS.roni,
        (tx) =>
          tx`insert into public.projects (workspace_id, name, created_by)
             values (${SOLID}, 'x', ${USERS.roni})`,
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
