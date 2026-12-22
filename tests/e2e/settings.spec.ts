import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Workspace settings end to end (issue #18) against a local Supabase stack
// with the seed: the owner ליאור saves a budget and a role change and invites
// someone; a member (יוני) sees the screen read-only. Everything is put back
// afterwards, since other tests read SOLID's budgets and roles. Not run in CI
// (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3118 pnpm dev --port 3118
//   BASE_URL=http://localhost:3118 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/settings.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3118";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
const SOLID = "10000000-0000-4000-8000-000000000001";
const YONI = "00000000-0000-4000-8000-000000000003";
const invitee = `invitee-${Date.now()}@example.com`;

test.skip(!dbUrl, "DATABASE_URL is not set");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

async function mailIds(email: string): Promise<string[]> {
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: { ID: string }[] };
  return (body.messages ?? []).map((m) => m.ID);
}

async function signIn(page: Page, email: string) {
  const seen = await mailIds(email);
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  let id: string | undefined;
  await expect
    .poll(
      async () => (id = (await mailIds(email)).find((m) => !seen.includes(m))),
      { timeout: 20_000 },
    )
    .toBeTruthy();
  const message = (await (
    await fetch(`${mailpitUrl}/api/v1/message/${id}`)
  ).json()) as { HTML: string };
  await page.goto(
    /href="([^"]+)"/.exec(message.HTML)![1].replaceAll("&amp;", "&"),
  );
  await expect(page).toHaveURL(`${baseUrl}/`);
}

async function openSettings(page: Page) {
  await page.goto(`${baseUrl}/settings`);
  await expect(page.getByLabel("תפקיד: דנה")).toBeVisible({ timeout: 30_000 });
}

test.afterAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    await sql`
      update public.workspaces
      set monthly_budget_usd = 500, max_run_budget_usd = 3, max_agent_depth = 3
      where id = ${SOLID}`;
    await sql`
      update public.members set role = 'member'
      where workspace_id = ${SOLID} and user_id = ${YONI}`;
    await sql`delete from public.invitations where email = ${invitee}`;
  } finally {
    await sql.end();
  }
});

test("the owner saves budgets and roles, and invites", async ({ page }) => {
  await signIn(page, "lior@example.com");
  await openSettings(page);

  await page.getByLabel("תקציב AI חודשי").fill("$750");
  await page.getByLabel("מקסימום לריצה").fill("$4.50");
  await page.getByLabel("עומק סוכני משנה מקסימלי").fill("2");
  await page.getByLabel("תפקיד: יוני").selectOption("viewer");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("status")).toHaveText("נשמר");

  await page.getByRole("button", { name: "הזמנה" }).click();
  await page.getByLabel("אימייל להזמנה").fill(invitee);
  await page.getByRole("button", { name: "שלח הזמנה" }).click();
  await expect(page.getByText(invitee)).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("תקציב AI חודשי")).toHaveValue("$750", {
    timeout: 30_000,
  });
  await expect(page.getByLabel("מקסימום לריצה")).toHaveValue("$4.50");
  await expect(page.getByLabel("עומק סוכני משנה מקסימלי")).toHaveValue("2");
  await expect(page.getByLabel("תפקיד: יוני")).toHaveValue("viewer");
  await expect(page.getByText(invitee)).toBeVisible();
  // The invitation email went out.
  await expect.poll(async () => (await mailIds(invitee)).length).toBe(1);

  // Bad input is refused with a reason.
  await page.getByLabel("עומק סוכני משנה מקסימלי").fill("99");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("מספר שלם בין 1 ל-10.")).toBeVisible();
});

test("a member sees settings read-only", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, "yoni@example.com");
  // The first test made יוני a viewer; either way the screen is read-only.
  await openSettings(page);
  await expect(page.getByRole("button", { name: "שמירה" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "הזמנה" })).toHaveCount(0);
  await expect(page.getByLabel("תקציב AI חודשי")).toBeDisabled();
});
