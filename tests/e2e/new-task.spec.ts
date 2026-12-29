import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { signInWithMagicLink } from "../support/run-sign-in";

// The "new task" buttons of the dashboard and the list view (#51), against a
// local Supabase stack with the seed. The created tasks are deleted afterwards.
// Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3151 pnpm dev --port 3151
//   BASE_URL=http://localhost:3151 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/new-task.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3151";
const dbUrl = process.env.DATABASE_URL ?? "";

test.skip(!dbUrl, "DATABASE_URL is not set");
test.use({ viewport: { width: 1440, height: 900 } });

const stamp = Date.now();

test.afterAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    await sql`delete from public.tasks where title like ${`E2E ${stamp}%`}`;
  } finally {
    await sql.end();
  }
});

async function create(page: Page, button: string, title: string) {
  const dialog = page.getByRole("dialog", { name: "משימה חדשה" });
  // A click before React hydrates the page does nothing, so try again.
  await expect(async () => {
    await page
      .locator("main header")
      .getByRole("button", { name: button })
      .click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(dialog.getByLabel("כותרת המשימה")).toBeFocused();
  await expect(dialog.getByLabel("פרויקט")).toBeEnabled();
  await dialog.getByLabel("כותרת המשימה").fill(title);
  return dialog;
}

test("opens a form from the dashboard and the list, and saves the task", async ({
  page,
}, testInfo) => {
  await signInWithMagicLink(page, baseUrl, "lior@example.com");

  const first = `E2E ${stamp} dashboard`;
  const dialog = await create(page, "משימה חדשה", first);
  await expect(page).toHaveURL(`${baseUrl}/`);
  await page.screenshot({ path: testInfo.outputPath("new-task-form.png") });
  await dialog.getByRole("button", { name: "יצירת משימה" }).click();
  await expect(page).toHaveURL(/\/tasks\/\d+$/);
  await expect(page.getByRole("heading", { name: first })).toBeVisible();

  await page.goto(`${baseUrl}/projects/marketing-q1/list`);
  const second = `E2E ${stamp} list`;
  await (
    await create(page, "משימה", second)
  )
    .getByLabel("כותרת המשימה")
    .press("Enter");
  await expect(page).toHaveURL(/\/tasks\/\d+$/);
  await expect(page.getByRole("heading", { name: second })).toBeVisible();

  // Back on the list, the new task is there without a reload.
  await page.goBack();
  await expect(page.getByRole("table", { name: "משימות" })).toContainText(
    second,
  );
});
