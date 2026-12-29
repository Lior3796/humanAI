import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { signInWithMagicLink } from "../support/run-sign-in";

// The sidebar end to end against a local Supabase stack with the seed: the
// approvals badge follows decisions (#47), and the user is the signed-in one,
// also after a rename (#48). The approvals are the test's own and have no run,
// so no agent is resumed or stopped; they are deleted, and יוני's name and
// preferences restored, afterwards. Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3147 pnpm dev --port 3147
//   BASE_URL=http://localhost:3147 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/sidebar.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3147";
const dbUrl = process.env.DATABASE_URL ?? "";
const SOLID = "10000000-0000-4000-8000-000000000001";
const YONI = "00000000-0000-4000-8000-000000000003";
// A finished task, so deciding does not change its status.
const TASK_139 = "30000000-0000-4000-8000-000000000139";
const AGENT_139 = "40000000-0000-4000-8000-000000000139";

test.skip(!dbUrl, "DATABASE_URL is not set");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

const approvals = (page: Page) =>
  page.getByRole("navigation").getByRole("link", { name: /^אישורים/ });
const user = (page: Page) => page.locator('aside a[href="/profile"]');
const badge = (count: number) => `אישורים${count || ""}`;

async function withDb<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

test.describe("approvals badge", () => {
  const created: string[] = [];
  let before = 0;

  async function addPending(summary: string) {
    await withDb(async (sql) => {
      const [row] = await sql<{ id: string }[]>`
        insert into public.approvals
          (workspace_id, task_id, agent_id, kind, status, summary, cost_usd)
        values (${SOLID}, ${TASK_139}, ${AGENT_139}, 'external_action',
          'pending', ${summary}, 0)
        returning id`;
      created.push(row!.id);
    });
  }

  test.beforeAll(async () => {
    await withDb(async (sql) => {
      const [row] = await sql<{ count: number }[]>`
        select count(*)::int as count from public.approvals
        where workspace_id = ${SOLID} and status = 'pending'`;
      before = row!.count;
    });
    await addPending("בדיקת צד 1");
    await addPending("בדיקת צד 2");
  });

  test.afterAll(async () => {
    if (created.length === 0) return;
    await withDb(
      (sql) => sql`delete from public.approvals where id in ${sql(created)}`,
    );
  });

  test("drops after each decision and stays right after a refresh", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    await signInWithMagicLink(page, baseUrl, "lior@example.com");
    await expect(approvals(page)).toHaveText(badge(before + 2));
    await expect(user(page)).toHaveText("ליאור");
    await page.evaluate(() => document.fonts.ready);
    await page
      .locator("aside")
      .screenshot({ path: testInfo.outputPath("sidebar-lior.png") });

    // A request added elsewhere shows with the queue, without a reload.
    await page.goto(`${baseUrl}/projects`);
    await expect(approvals(page)).toHaveText(badge(before + 2));
    await addPending("בדיקת צד 3");
    await approvals(page).click();
    const pendingTab = page.getByRole("button", { name: /^ממתינים/ });
    await expect(pendingTab).toHaveText(`ממתינים · ${before + 3}`);
    await expect(approvals(page)).toHaveText(badge(before + 3));

    // Another user's decision arrives with the next navigation.
    await withDb(
      (sql) => sql`
        update public.approvals set status = 'approved', decided_at = now()
        where id = ${created[2]!}`,
    );
    await page.getByRole("link", { name: "פרויקטים", exact: true }).click();
    await expect(page).toHaveURL(`${baseUrl}/projects`);
    await expect(approvals(page)).toHaveText(badge(before + 2));

    // And without any navigation, within about 30 seconds.
    await addPending("בדיקת צד 4");
    await expect(approvals(page)).toHaveText(badge(before + 3), {
      timeout: 35_000,
    });
    await withDb(
      (sql) => sql`delete from public.approvals where id = ${created[3]!}`,
    );

    // A full load uses the server's data: no extra request for the queue.
    let queueRequests = 0;
    page.on("request", (r) => {
      if (r.url() === `${baseUrl}/api/approvals`) queueRequests++;
    });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/approvals/*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${baseUrl}/approvals`);

    // Approving at once, with a slow answer, keeps the rest on screen.
    const first = page.getByRole("article", { name: /בדיקת צד 1/ });
    const second = page.getByRole("article", { name: /בדיקת צד 2/ });
    await first.getByRole("button", { name: "אישור" }).click();
    await expect(first).toHaveCount(0);
    await expect(approvals(page)).toHaveText(badge(before + 1));
    await page.waitForTimeout(1_500);
    await expect(second).toBeVisible();
    await expect(pendingTab).toHaveText(`ממתינים · ${before + 1}`);
    await expect(approvals(page)).toHaveText(badge(before + 1));
    expect(queueRequests).toBe(0);
    const saved = page.waitForResponse(/\/api\/approvals\/.+/);
    release();
    await saved;

    await second.getByRole("button", { name: "דחייה" }).click();
    await expect(approvals(page)).toHaveText(badge(before));

    // Both are saved, then a refresh shows the same count.
    await expect
      .poll(() =>
        withDb(async (sql) => {
          const rows = await sql<{ status: string }[]>`
            select status from public.approvals
            where id in ${sql(created.slice(0, 2))} order by summary`;
          return rows.map((r) => r.status);
        }),
      )
      .toEqual(["approved", "rejected"]);
    await page.reload();
    await expect(user(page)).toHaveText("ליאור");
    await expect(approvals(page)).toHaveText(badge(before));
  });
});

test.describe("signed-in user", () => {
  let hadPreferences = false;

  test.beforeAll(async () => {
    const rows = await withDb(
      (sql) =>
        sql`select 1 from public.user_preferences where user_id = ${YONI}`,
    );
    hadPreferences = rows.length > 0;
  });

  test.afterAll(async () => {
    await withDb(async (sql) => {
      await sql`update public.members set display_name = 'יוני' where user_id = ${YONI}`;
      if (!hadPreferences) {
        await sql`delete from public.user_preferences where user_id = ${YONI}`;
      }
    });
  });

  test("is יוני, and follows a new name saved on /profile", async ({
    page,
  }, testInfo) => {
    await signInWithMagicLink(page, baseUrl, "yoni@example.com");
    await expect(user(page)).toHaveText("יוני");
    await expect(
      page.locator("aside").getByText("י", { exact: true }),
    ).toBeVisible();
    await page
      .locator("aside")
      .screenshot({ path: testInfo.outputPath("sidebar-yoni.png") });

    await user(page).click();
    await page.getByLabel("שם מלא").fill("בדיקה יוני");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(user(page)).toHaveText("בדיקה יוני");
    await expect(
      page.locator("aside").getByText("ב", { exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(user(page)).toHaveText("בדיקה יוני");
  });

  test("falls back to the email without a workspace (on a not-found task)", async ({
    page,
  }) => {
    const email = `e2e-sidebar-${Date.now()}@example.com`;
    try {
      await signInWithMagicLink(page, baseUrl, email, "/onboarding");
      await page.goto(`${baseUrl}/tasks/1`);
      await expect(user(page)).toHaveText(email);
      await expect(approvals(page)).toHaveText(badge(0));
    } finally {
      await withDb((sql) => sql`delete from auth.users where email = ${email}`);
    }
  });
});

test("a new workspace shows its own name and no agents (#49, #50)", async ({
  page,
}, testInfo) => {
  const email = `e2e-sidebar-new-${Date.now()}@example.com`;
  const name = `E2E ${Date.now()}`;
  const workspace = page.locator("aside").getByText(name, { exact: true });
  const agents = page
    .getByRole("list", { name: "סוכנים פעילים עכשיו" })
    .getByRole("listitem");
  try {
    await signInWithMagicLink(page, baseUrl, email, "/onboarding");
    await page.getByLabel("שם ה-workspace").fill(name);
    await page.getByLabel("שם ה-workspace").press("Enter");
    await page.getByRole("button", { name: "דלג" }).click();
    await expect(page).toHaveURL(`${baseUrl}/`);

    await expect(workspace).toBeVisible();
    await expect(page.locator("aside")).not.toContainText("SOLID");
    await expect(agents).toHaveCount(0);
    await page
      .locator("aside")
      .screenshot({ path: testInfo.outputPath("sidebar-new.png") });

    await page.reload();
    await expect(workspace).toBeVisible();
    await expect(agents).toHaveCount(0);
  } finally {
    await withDb(async (sql) => {
      await sql`delete from public.workspaces where name = ${name}`;
      await sql`delete from auth.users where email = ${email}`;
    });
  }
});

test("lists the workspace's running agents", async ({ page }, testInfo) => {
  await signInWithMagicLink(page, baseUrl, "lior@example.com");
  await expect(
    page.locator("aside").getByText("SOLID", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "סוכנים פעילים עכשיו" })
      .getByRole("listitem"),
  ).toHaveText([/סוכן מחקר · #142/, /סוכן תוכן · #151/]);
  await page.screenshot({ path: testInfo.outputPath("dashboard-lior.png") });
});
