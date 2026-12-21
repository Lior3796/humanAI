import { expect, test } from "@playwright/test";
import postgres from "postgres";

// Projects list end to end (issue #8) against a local Supabase stack with the
// seed: ליאור creates a project, it shows in the grid at once and is still
// there after a reload. The project is deleted afterwards so the seed stays as
// it was. Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3107 pnpm dev --port 3107
//   BASE_URL=http://localhost:3107 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/projects.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3107";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
const email = "lior@example.com";
const name = `E2E פרויקט ${Date.now()}`;

test.skip(!dbUrl, "DATABASE_URL is not set");
test.use({ viewport: { width: 1440, height: 900 } });

async function mailIds(): Promise<string[]> {
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: { ID: string }[] };
  return (body.messages ?? []).map((m) => m.ID);
}

test.afterAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    await sql`delete from public.projects where name = ${name}`;
  } finally {
    await sql.end();
  }
});

test("a new project shows at once and survives a reload", async ({ page }) => {
  const seen = await mailIds();
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  let id: string | undefined;
  await expect
    .poll(async () => (id = (await mailIds()).find((m) => !seen.includes(m))), {
      timeout: 20_000,
    })
    .toBeTruthy();
  const message = (await (
    await fetch(`${mailpitUrl}/api/v1/message/${id}`)
  ).json()) as { HTML: string };
  await page.goto(
    /href="([^"]+)"/.exec(message.HTML)![1].replaceAll("&amp;", "&"),
  );
  await expect(page).toHaveURL(`${baseUrl}/`);

  await page.goto(`${baseUrl}/projects`);
  await expect(page.getByRole("link", { name: /שיווק Q1/ })).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole("button", { name: "פרויקט חדש", exact: true }).click();
  const field = page.getByLabel("שם הפרויקט");
  await expect(field).toBeFocused();
  await field.fill(name);
  await field.press("Enter");

  const card = page.getByRole("link", { name: new RegExp(name) });
  await expect(card).toBeVisible();
  await expect(card).toContainText("0 משימות · ללא סוכנים");
  await expect(page.getByRole("form", { name: "פרויקט חדש" })).toHaveCount(0);
  await expect(card).toHaveAttribute(
    "href",
    /^\/projects\/[0-9a-f-]{36}\/board$/,
  );
  await expect(page.getByRole("button", { name: /^הכול · 6/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible({
    timeout: 30_000,
  });
});
