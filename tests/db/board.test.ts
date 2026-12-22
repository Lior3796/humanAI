/**
 * The board (screen 05): loading, moving and adding cards against the seeded
 * database, as the user under RLS. Every test is rolled back.
 * Needs `DATABASE_URL`; skipped when it is not set.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { createTask, loadBoard, loadBoardPage, moveTask } from "@/db/board";
import { columnCards } from "@/lib/board/move";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
};
const Q1 = "20000000-0000-4000-8000-000000000001";
const T = (n: number) => `30000000-0000-4000-8000-000000000${n}`;

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("board data", () => {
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

  it("ליאור's board: project, chips and 'mine'", async () => {
    const d = await as(USERS.lior, (tx) => loadBoardPage(tx, USERS.lior, Q1));
    expect(d?.project).toEqual({ id: Q1, name: "שיווק Q1" });
    expect(d?.workspace.name).toBe("SOLID");
    expect(d?.canEdit).toBe(true);
    const byNumber = new Map(d!.cards.map((c) => [c.number, c]));
    // Lime only for a live run.
    expect(byNumber.get(142)).toMatchObject({
      chip: "רץ · 3 סוכני משנה",
      chipAi: true,
    });
    expect(byNumber.get(151)).toMatchObject({ chip: "רץ", chipAi: true });
    expect(byNumber.get(147)).toMatchObject({
      chip: "מבקש לסגור",
      chipAi: false,
    });
    expect(byNumber.get(155)).toMatchObject({
      chip: "מחכה להתחלה",
      chipAi: false,
    });
    // Mine: assigned to ליאור (150, 138) or to an agent ליאור created (142, 155, 139).
    expect(
      d!.cards
        .filter((c) => c.mine)
        .map((c) => c.number)
        .sort(),
    ).toEqual([138, 139, 142, 150, 155]);
  });

  it("other workspaces see nothing; viewers may not edit", async () => {
    expect(
      await as(USERS.omer, (tx) => loadBoardPage(tx, USERS.omer, Q1)),
    ).toBeNull();
    const roni = await as(USERS.roni, (tx) =>
      loadBoardPage(tx, USERS.roni, Q1),
    );
    expect(roni?.canEdit).toBe(false);
    expect(
      await as(USERS.roni, (tx) => moveTask(tx, T(150), "done", [T(150)])),
    ).toEqual({ status: "not_found" });
  });

  it("a move changes the column and renumbers it", async () => {
    const after = await as(USERS.lior, async (tx) => {
      // #150 from לביצוע to בעבודה, between #138 and #142.
      expect(
        await moveTask(tx, T(150), "in_progress", [
          T(138),
          T(150),
          T(142),
          T(151),
        ]),
      ).toEqual({ status: "ok" });
      return loadBoard(tx, Q1, USERS.lior);
    });
    expect(columnCards(after, "in_progress").map((c) => c.number)).toEqual([
      138, 150, 142, 151,
    ]);
    expect(columnCards(after, "todo").map((c) => c.number)).toEqual([153, 155]);
  });

  it("a move ignores ids from other projects", async () => {
    const after = await as(USERS.lior, async (tx) => {
      // #156 is in אתר חדש: its position must not change.
      await moveTask(tx, T(150), "todo", [T(156), T(150)]);
      return tx<
        { position: number }[]
      >`select position from public.tasks where id = ${T(156)}`;
    });
    expect(after[0]?.position).toBe(1);
  });

  it("adds a card at the end of a column with the next number", async () => {
    const { max, row, cards } = await as(USERS.lior, async (tx) => {
      const [{ max }] = await tx<{ max: number }[]>`
        select max(number)::int as max from public.tasks
        where workspace_id = (select workspace_id from public.projects where id = ${Q1})`;
      const row = await createTask(tx, USERS.lior, Q1, "משימה חדשה", "todo");
      return { max, row, cards: await loadBoard(tx, Q1, USERS.lior) };
    });
    expect(row?.number).toBe(max + 1);
    expect(columnCards(cards, "todo").at(-1)).toMatchObject({
      number: max + 1,
      title: "משימה חדשה",
    });
  });

  it("viewers cannot add cards (RLS)", async () => {
    await expect(
      as(USERS.roni, (tx) => createTask(tx, USERS.roni, Q1, "x", "todo")),
    ).rejects.toThrow(/row-level security/);
  });
});
