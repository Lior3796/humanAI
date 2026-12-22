/**
 * The agent tree of task #142 (screen 10) against the seeded database.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadAgentTree } from "@/db/agent-tree";
import { stopRunRow } from "@/lib/agents/runs";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
};
const ROOT = "40000000-0000-4000-8000-000000000142";

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("agent tree data", () => {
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

  it("#142: the tree follows parent_agent_id, like the design", async () => {
    const d = await as(USERS.lior, (tx) => loadAgentTree(tx, 142));
    expect(d).not.toBeNull();
    if (!d) return;

    expect(d.task).toMatchObject({ number: 142, title: "מחקר מתחרים בשוק" });
    expect(d).toMatchObject({
      depth: 2,
      maxDepth: 3,
      costUsd: "0.84",
      budgetUsd: "3.00",
    });
    expect(
      d.nodes.map((n) => [n.name, n.depth, n.parentId === null ? null : "p"]),
    ).toEqual([
      ["סוכן מחקר", 0, null],
      ["איסוף רשימה", 1, "p"],
      ["השוואת מחירים", 1, "p"],
      ["סקירת פיצ׳רים", 1, "p"],
      ["ניתוח מחירונים", 2, "p"],
    ]);
    const byName = Object.fromEntries(d.nodes.map((n) => [n.name, n]));
    expect(byName["סוכן מחקר"]).toMatchObject({
      id: ROOT,
      status: "running",
      costUsd: "0.38",
      createdByName: "ליאור",
    });
    expect(byName["ניתוח מחירונים"]!.parentId).toBe(
      byName["השוואת מחירים"]!.id,
    );
    expect(byName["איסוף רשימה"]).toMatchObject({
      status: "done",
      costUsd: "0.12",
    });
    // Every node opens its latest run.
    expect(byName["סוכן מחקר"]!.runId).toBe(
      "50000000-0000-4000-8000-000000000142",
    );
    expect(d.nodes.every((n) => n.runId)).toBe(true);
    // The finished sub-agent's run is not live; the 4 others are.
    expect(d.liveRunIds).toHaveLength(4);
    expect(d.liveRunIds).not.toContain("50000000-0000-4000-8000-000000001421");
  });

  it("a task without agents, a missing task and another workspace give null", async () => {
    expect(await as(USERS.lior, (tx) => loadAgentTree(tx, 138))).toBeNull();
    expect(await as(USERS.lior, (tx) => loadAgentTree(tx, 99999))).toBeNull();
    // Acme's owner cannot see SOLID's #142.
    expect(await as(USERS.omer, (tx) => loadAgentTree(tx, 142))).toBeNull();
  });

  it("stopping the live runs empties liveRunIds", async () => {
    const after = await as(USERS.lior, async (tx) => {
      const tree = await loadAgentTree(tx, 142);
      for (const id of tree!.liveRunIds) await stopRunRow(tx, id);
      return loadAgentTree(tx, 142);
    });
    expect(after?.liveRunIds).toEqual([]);
    expect(after?.nodes.filter((n) => n.status === "stopped")).toHaveLength(4);
  });

  it("viewers can read the tree but not stop it", async () => {
    const d = await as(USERS.roni, (tx) => loadAgentTree(tx, 142));
    expect(d?.nodes).toHaveLength(5);
    const stopped = await as(USERS.roni, (tx) =>
      stopRunRow(tx, "50000000-0000-4000-8000-000000000142"),
    );
    expect(stopped).toBe(false);
  });
});
