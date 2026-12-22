/**
 * The agents screen (12) against the seeded database.
 *
 * Needs the local Supabase database with the seed and `DATABASE_URL`; skipped
 * when it is not set. Queries run as the user under RLS, like the app does,
 * and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadAgents } from "@/db/agents";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("agents data", () => {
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

  it("ליאור sees SOLID's top-level agents like screen 12", async () => {
    const d = await as(USERS.lior, (tx) => loadAgents(tx, USERS.lior));
    expect(d).not.toBeNull();
    if (!d) return;

    expect(d.workspace).toEqual({ name: "SOLID", monthlyBudgetUsd: 500 });
    // Running, then awaiting approval, idle and done; by task number inside.
    expect(
      d.agents.map((a) => [
        a.name,
        a.taskNumber,
        a.template,
        a.model,
        a.status,
        a.costUsd,
        a.createdBy,
      ]),
    ).toEqual([
      [
        "סוכן מחקר",
        142,
        "research",
        "Claude Sonnet",
        "running",
        "0.84",
        "ליאור",
      ],
      ["סוכן תוכן", 151, "content", "GPT", "running", "0.31", "דנה"],
      [
        "סוכן תוכן",
        147,
        "content",
        "Claude Sonnet",
        "awaiting_approval",
        "1.92",
        "דנה",
      ],
      [
        "סוכן קוד",
        156,
        "code",
        "Claude Sonnet",
        "awaiting_approval",
        "0.12",
        "יוני",
      ],
      ["סוכן סיכום", 155, "content", "Claude Haiku", "idle", "0.00", "ליאור"],
      ["סוכן מחקר", 139, "research", "Gemini", "done", "0.66", "ליאור"],
    ]);
    // Sub-agents count toward their template's uses, not as rows.
    expect(d.templateUses).toEqual({ research: 6, content: 3, code: 1 });
    expect(d.monthCostUsd).toBeGreaterThan(0);
  });

  it("never shows another workspace's agents", async () => {
    const solid = await as(USERS.lior, (tx) => loadAgents(tx, USERS.lior));
    expect(solid?.agents.some((a) => a.name === "Acme agent")).toBe(false);
    const acme = await as(USERS.omer, (tx) => loadAgents(tx, USERS.omer));
    expect(acme?.agents.map((a) => a.name)).toEqual(["Acme agent"]);
    expect(acme?.templateUses).toEqual({ research: 1 });
  });

  it("returns null for a user with no workspace", async () => {
    expect(
      await as(USERS.stranger, (tx) => loadAgents(tx, USERS.stranger)),
    ).toBeNull();
  });
});
