/**
 * The profile screen (14) against the seeded database: loading, saving,
 * renaming through public.set_my_display_name, and RLS on user_preferences.
 *
 * Needs the local Supabase database with the seed (and the user_preferences
 * migration) and `DATABASE_URL`; skipped when it is not set. Queries run as
 * the user under RLS, like the app does, and every test is rolled back.
 */
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { loadProfile, saveProfile } from "@/db/profile";
import { DEFAULT_PREFERENCES } from "@/lib/profile/prefs";

const url = process.env.DATABASE_URL;

const USERS = {
  lior: "00000000-0000-4000-8000-000000000001", // SOLID owner
  dana: "00000000-0000-4000-8000-000000000002", // SOLID admin
  roni: "00000000-0000-4000-8000-000000000004", // SOLID viewer
  stranger: "00000000-0000-4000-8000-0000000000ff", // no workspace
};

type Tx = postgres.TransactionSql;
const ROLLBACK = Symbol("rollback");

describe.skipIf(!url)("profile data", () => {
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

  it("ליאור: name, role, workspace and default preferences", async () => {
    const p = await as(USERS.lior, (tx) =>
      loadProfile(tx, USERS.lior, "lior@example.com"),
    );
    expect(p).toEqual({
      user: {
        email: "lior@example.com",
        displayName: "ליאור",
        role: "owner",
        workspaceName: "SOLID",
      },
      preferences: DEFAULT_PREFERENCES,
    });
  });

  it("returns null for a user with no workspace", async () => {
    const p = await as(USERS.stranger, (tx) =>
      loadProfile(tx, USERS.stranger, "x@example.com"),
    );
    expect(p).toBeNull();
  });

  it("saves the name and preferences, and saves again over them", async () => {
    const p = await as(USERS.roni, async (tx) => {
      const notifications = {
        ...DEFAULT_PREFERENCES.notifications,
        daily_digest: { app: true, email: false },
      };
      await saveProfile(tx, USERS.roni, {
        displayName: "  רוני   כהן ",
        theme: "dark",
        language: "en",
        notifications,
      });
      await saveProfile(tx, USERS.roni, {
        displayName: "רוני כהן",
        theme: "dark",
        language: "he",
        notifications,
      });
      return loadProfile(tx, USERS.roni, "roni@example.com");
    });
    // A viewer may still change their own profile.
    expect(p?.user.displayName).toBe("רוני כהן");
    expect(p?.user.role).toBe("viewer");
    expect(p?.preferences.theme).toBe("dark");
    expect(p?.preferences.language).toBe("he");
    expect(p?.preferences.notifications.daily_digest).toEqual({
      app: true,
      email: false,
    });
  });

  it("renaming touches only the caller's own member rows", async () => {
    const names = await as(USERS.dana, async (tx) => {
      await tx`select public.set_my_display_name('דנה לוי')`;
      return tx<{ display_name: string }[]>`
        select display_name from public.members
        where workspace_id = '10000000-0000-4000-8000-000000000001'
        order by created_at, user_id`;
    });
    expect(names.map((r) => r.display_name)).toEqual([
      "ליאור",
      "דנה לוי",
      "יוני",
      "רוני",
    ]);
  });

  it("refuses an empty name", async () => {
    await expect(
      as(USERS.lior, (tx) => tx`select public.set_my_display_name('   ')`),
    ).rejects.toThrow(/invalid display name/);
  });

  it("members still cannot raise their own role", async () => {
    const rows = await as(
      USERS.roni,
      (tx) =>
        tx`update public.members set role = 'owner'
           where user_id = ${USERS.roni} returning id`,
    );
    expect(rows).toHaveLength(0);
  });

  it("users never see or change each other's preferences", async () => {
    const [seen, changed] = await as(USERS.lior, async (tx) => {
      await saveProfile(tx, USERS.lior, {
        displayName: "ליאור",
        theme: "dark",
        language: "he",
        notifications: DEFAULT_PREFERENCES.notifications,
      });
      // Switch to דנה inside the same transaction.
      const claims = JSON.stringify({ sub: USERS.dana, role: "authenticated" });
      await tx`select set_config('request.jwt.claims', ${claims}, true)`;
      const seen = await tx`select * from public.user_preferences`;
      const changed = await tx`
        update public.user_preferences set theme = 'light'
        where user_id = ${USERS.lior} returning user_id`;
      return [seen, changed];
    });
    expect(seen).toHaveLength(0);
    expect(changed).toHaveLength(0);

    await expect(
      as(
        USERS.dana,
        (tx) =>
          tx`insert into public.user_preferences (user_id) values (${USERS.lior})`,
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
