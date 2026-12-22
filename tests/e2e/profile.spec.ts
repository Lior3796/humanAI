import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Profile end to end (issue #19) against a local Supabase stack with the seed:
// ליאור renames themselves, switches to the dark theme and changes a
// notification; all of it survives a reload, and the dark theme holds on the
// other screens. Saves screenshots: /profile next to
// design/screenshots/14-profile.png, and the dark theme on several screens.
// Restores ליאור's name and preferences afterwards (other tests rely on them).
// Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3119 pnpm dev --port 3119
//   BASE_URL=http://localhost:3119 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/profile.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3119";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
const email = "lior@example.com";
const LIOR = "00000000-0000-4000-8000-000000000001";

test.skip(!dbUrl, "DATABASE_URL is not set");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

async function mailIds(): Promise<string[]> {
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: { ID: string }[] };
  return (body.messages ?? []).map((m) => m.ID);
}

async function signIn(page: Page) {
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
}

async function restore() {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    await sql`delete from public.user_preferences where user_id = ${LIOR}`;
    await sql`update public.members set display_name = 'ליאור' where user_id = ${LIOR}`;
  } finally {
    await sql.end();
  }
}

test.beforeAll(restore);
test.afterAll(restore);

test("profile next to its design, then save and reload", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await page.goto(`${baseUrl}/profile`);
  await expect(page.getByRole("table")).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);

  const built = await page.screenshot({
    path: testInfo.outputPath("14-profile.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/14-profile.png"),
  );
  const img = (b: Buffer) =>
    `<img style="width:720px;outline:1px dashed gray" src="data:image/png;base64,${b.toString("base64")}">`;
  const compare = await page.context().newPage();
  await compare.setViewportSize({ width: 1500, height: 520 });
  await compare.setContent(
    `<body style="margin:0;font-family:sans-serif;padding:12px"><p>design | build</p><div style="display:flex;gap:12px">${img(design)}${img(built)}</div></body>`,
  );
  await compare.screenshot({
    path: testInfo.outputPath("compare.png"),
    fullPage: true,
  });
  await compare.close();

  await page.getByLabel("שם מלא").fill("ליאור ס");
  await page.getByLabel("ערכת נושא").selectOption("dark");
  await page.getByRole("checkbox", { name: "סיכום יומי: באפליקציה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("נשמר", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByLabel("שם מלא")).toHaveValue("ליאור ס", {
    timeout: 30_000,
  });
  await expect(page.getByLabel("ערכת נושא")).toHaveValue("dark");
  await expect(
    page.getByRole("checkbox", { name: "סיכום יומי: באפליקציה" }),
  ).toBeChecked();
  await expect(page.getByText("SOLID / ליאור ס")).toBeVisible();
});

test("the dark theme holds on every screen", async ({ page }, testInfo) => {
  await signIn(page);
  await page.goto(`${baseUrl}/profile`);
  await page.getByLabel("ערכת נושא").selectOption("dark");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("נשמר", { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  for (const [name, path] of [
    ["dashboard", "/"],
    ["projects", "/projects"],
    ["profile", "/profile"],
    ["settings", "/settings"],
  ] as const) {
    await page.goto(`${baseUrl}${path}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForLoadState("networkidle");
    // The page ground uses the dark token.
    const bg = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    expect(bg).toBe("rgb(10, 10, 10)");
    await page.screenshot({ path: testInfo.outputPath(`dark-${name}.png`) });
  }
});
