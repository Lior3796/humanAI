/**
 * Row level security: a user sees and changes only their own workspaces.
 *
 * Needs the local Supabase database with the seed (`pnpm supabase start`, or
 * `pnpm supabase db reset`) and `DATABASE_URL`; skipped when it is not set.
 * Every test runs in a transaction that is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { BOARD_COLUMNS, formatBoard, loadBoard } from "@/db/board";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  omer: "00000000-0000-4000-8000-000000000011", // Acme owner
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};
const SOLID = "10000000-0000-4000-8000-000000000001";
const ACME = "10000000-0000-4000-8000-000000000002";
const SOLID_PROJECT = "20000000-0000-4000-8000-000000000001";
const ACME_PROJECT = "20000000-0000-4000-8000-000000000011";
const SOLID_TASK = "30000000-0000-4000-8000-000000000142";
const ACME_TASK = "30000000-0000-4000-8000-100000000001";

/** Every table, with the column that holds its workspace. */
const TABLES = [
  ["workspaces", "id"],
  ["members", "workspace_id"],
  ["projects", "workspace_id"],
  ["tasks", "workspace_id"],
  ["agents", "workspace_id"],
  ["agent_runs", "workspace_id"],
  ["run_steps", "workspace_id"],
  ["approvals", "workspace_id"],
  ["artifacts", "workspace_id"],
  ["comments", "workspace_id"],
] as const;

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("row level security", () => {
  const sql = postgres(url ?? "", { prepare: false, onnotice: () => {} });
  afterAll(() => sql.end());

  /** Runs `fn` as `user` (or as `anon` for null), then rolls back. */
  async function as<T>(
    user: string | null,
    fn: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    let result: T | undefined;
    await sql
      .begin(async (tx) => {
        if (user) {
          const claims = JSON.stringify({ sub: user, role: "authenticated" });
          await tx`select set_config('request.jwt.claims', ${claims}, true)`;
          await tx`set local role authenticated`;
        } else {
          await tx`set local role anon`;
        }
        result = await fn(tx);
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
    return result as T;
  }

  /** Runs a statement in a savepoint and returns its error, if any. */
  async function errorOf(tx: Tx, fn: (sp: Tx) => Promise<unknown>) {
    try {
      await tx.savepoint((sp) => fn(sp));
      return null;
    } catch (error) {
      return error as postgres.PostgresError;
    }
  }

  async function visibleWorkspaces(tx: Tx, table: string, column: string) {
    const rows = await tx<{ ws: string; n: number }[]>`
      select ${tx(column)} as ws, count(*)::int as n
      from public.${tx(table)} group by 1`;
    return Object.fromEntries(rows.map((r) => [r.ws, r.n]));
  }

  it.each(TABLES)(
    "%s: each owner sees only their own workspace",
    async (table, column) => {
      const total = await visibleWorkspaces(
        sql as unknown as Tx,
        table,
        column,
      );
      expect(total[SOLID]).toBeGreaterThan(0);
      expect(total[ACME]).toBeGreaterThan(0);

      const lior = await as(USERS.lior, (tx) =>
        visibleWorkspaces(tx, table, column),
      );
      expect(lior).toEqual({ [SOLID]: total[SOLID] });

      const omer = await as(USERS.omer, (tx) =>
        visibleWorkspaces(tx, table, column),
      );
      expect(omer).toEqual({ [ACME]: total[ACME] });
    },
  );

  it.each(TABLES)(
    "%s: a user with no workspace and anon see nothing",
    async (table, column) => {
      expect(
        await as(USERS.stranger, (tx) => visibleWorkspaces(tx, table, column)),
      ).toEqual({});
      expect(
        await as(null, (tx) => visibleWorkspaces(tx, table, column)),
      ).toEqual({});
    },
  );

  it("members: a signed-in user can read their own member rows", async () => {
    const rows = await as(
      USERS.lior,
      (tx) => tx`select workspace_id, user_id, role from public.members
                 where user_id = auth.uid()`,
    );
    expect(rows).toEqual([
      { workspace_id: SOLID, user_id: USERS.lior, role: "owner" },
    ]);
    const none = await as(
      USERS.stranger,
      (tx) => tx`select 1 from public.members where user_id = auth.uid()`,
    );
    expect(none).toHaveLength(0);
  });

  it("cannot insert, update or delete in another workspace", async () => {
    await as(USERS.lior, async (tx) => {
      const insert = await errorOf(
        tx,
        (
          sp,
        ) => sp`insert into public.tasks (workspace_id, project_id, number, title)
                   values (${ACME}, ${ACME_PROJECT}, 999, 'hack')`,
      );
      expect(insert?.code).toBe("42501"); // RLS violation

      const updated = await tx`update public.tasks set title = 'hacked'
                               where id = ${ACME_TASK}`;
      expect(updated.count).toBe(0);
      const deleted = await tx`delete from public.comments
                               where workspace_id = ${ACME}`;
      expect(deleted.count).toBe(0);

      const join = await errorOf(
        tx,
        (
          sp,
        ) => sp`insert into public.members (workspace_id, user_id, role, display_name)
                   values (${ACME}, ${USERS.lior}, 'owner', 'ליאור')`,
      );
      expect(join?.code).toBe("42501");

      const move = await errorOf(
        tx,
        (sp) => sp`update public.tasks set workspace_id = ${ACME}
                   where id = ${SOLID_TASK}`,
      );
      expect(move).not.toBeNull();
    });
    const acmeTask =
      await sql`select title from public.tasks where id = ${ACME_TASK}`;
    expect(acmeTask[0].title).toBe("Acme secret roadmap");
  });

  it("cannot point a row at a parent in another workspace", async () => {
    await as(USERS.lior, async (tx) => {
      const error = await errorOf(
        tx,
        (
          sp,
        ) => sp`insert into public.comments (workspace_id, task_id, author_user_id, body)
                   values (${SOLID}, ${ACME_TASK}, ${USERS.lior}, 'x')`,
      );
      expect(error?.code).toBe("23503"); // foreign key violation
    });
  });

  it("editors can write, viewers can only read", async () => {
    await as(USERS.lior, async (tx) => {
      const rows =
        await tx`insert into public.tasks (workspace_id, project_id, number, title)
                            values (${SOLID}, ${SOLID_PROJECT}, 999, 'new') returning id`;
      expect(rows).toHaveLength(1);
    });
    await as(USERS.roni, async (tx) => {
      const tasks = await tx`select 1 from public.tasks`;
      expect(tasks.length).toBeGreaterThan(0);
      const insert = await errorOf(
        tx,
        (
          sp,
        ) => sp`insert into public.tasks (workspace_id, project_id, number, title)
                   values (${SOLID}, ${SOLID_PROJECT}, 999, 'new')`,
      );
      expect(insert?.code).toBe("42501");
      const updated = await tx`update public.tasks set title = 'x'
                               where id = ${SOLID_TASK}`;
      expect(updated.count).toBe(0);
    });
  });

  it("a new user can create a workspace and become its owner, once", async () => {
    const newUser = "00000000-0000-4000-8000-0000000000aa";
    await sql
      .begin(async (tx) => {
        await tx`insert into auth.users (id, email, aud, role)
                 values (${newUser}, 'new@example.com', 'authenticated', 'authenticated')`;
        const claims = JSON.stringify({ sub: newUser, role: "authenticated" });
        await tx`select set_config('request.jwt.claims', ${claims}, true)`;
        await tx`set local role authenticated`;

        const [ws] = await tx`insert into public.workspaces (name, slug)
                              values ('New', 'new') returning id, created_by`;
        expect(ws.created_by).toBe(newUser);
        await tx`insert into public.members (workspace_id, user_id, role, display_name)
                 values (${ws.id}, ${newUser}, 'owner', 'New')`;
        const own =
          await tx`select role from public.members where user_id = auth.uid()`;
        expect(own).toEqual([{ role: "owner" }]);

        // The bootstrap rule only works while the workspace has no members.
        const again = await errorOf(
          tx,
          (
            sp,
          ) => sp`insert into public.members (workspace_id, user_id, role, display_name)
                     values (${SOLID}, ${newUser}, 'owner', 'New')`,
        );
        expect(again?.code).toBe("42501");
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
  });

  it("seed fills the שיווק Q1 board like screen 05", async () => {
    const cards = await as(USERS.lior, (tx) => loadBoard(tx, SOLID_PROJECT));
    const board = Object.fromEntries(
      BOARD_COLUMNS.map(({ status, label }) => [
        label,
        cards
          .filter((c) => c.status === status)
          .map((c) =>
            [
              `#${c.number} ${c.title}`,
              c.assigneeKind === "agent" ? "AI" : c.assigneeName,
              c.chip,
              c.costUsd && `$${c.costUsd}`,
            ]
              .filter(Boolean)
              .join(" | "),
          ),
      ]),
    );
    expect(board).toEqual({
      לביצוע: [
        "#150 שיחת היכרות עם ספק | ליאור",
        "#153 עדכון מחירון | דנה",
        "#155 סיכום פגישת צוות | AI | מחכה להתחלה",
      ],
      בעבודה: [
        "#138 לסגור הצעת מחיר ללקוח | ליאור",
        "#142 מחקר מתחרים בשוק | AI | רץ · 3 סוכני משנה | $0.84",
        "#151 פוסטים לשבוע הבא | AI | רץ | $0.31",
      ],
      "ממתין לאישור": [
        "#147 כתיבת דף נחיתה | AI | מבקש לסגור | $1.92",
        "#149 ניקוי רשימת לידים | יוני",
      ],
      הושלם: [
        "#139 מחקר מילות מפתח | AI | אושר ע״י דנה | $0.66",
        "#140 עיצוב באנר | דנה",
      ],
    });
    expect(formatBoard(cards)).toContain("לביצוע 3");

    // Omer (Acme) cannot see SOLID's board at all.
    expect(await as(USERS.omer, (tx) => loadBoard(tx, SOLID_PROJECT))).toEqual(
      [],
    );
  });
});
