import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// Signs in as the seeded user ליאור (magic link from Mailpit), opens the list view of
// שיווק Q1, screenshots it at 1440x900, the size of design/screenshots/06-board-list.png, and
// saves a side-by-side page (design | build) to compare by eye. Needs the local
// Supabase stack with the seed and the dev server:
//   NEXT_PUBLIC_SITE_URL=http://localhost:3110 pnpm dev --port 3110
//   BASE_URL=http://localhost:3110 pnpm exec playwright test tests/visual/task-list.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3110";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const email = "lior@example.com";

test.use({ viewport: { width: 1440, height: 900 } });

async function mailIds(): Promise<string[]> {
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: { ID: string }[] };
  return (body.messages ?? []).map((m) => m.ID);
}

test("task list next to its design screenshot", async ({ page }, testInfo) => {
  const seen = await mailIds();
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await expect(page.getByText(/שלחנו קישור כניסה/)).toBeVisible();

  let id: string | undefined;
  await expect
    .poll(async () => (id = (await mailIds()).find((m) => !seen.includes(m))), {
      timeout: 20_000,
    })
    .toBeTruthy();
  const message = (await (
    await fetch(`${mailpitUrl}/api/v1/message/${id}`)
  ).json()) as { HTML: string };
  const link = /href="([^"]+)"/.exec(message.HTML)![1].replaceAll("&amp;", "&");

  await page.goto(link);
  await expect(page).toHaveURL(`${baseUrl}/`);
  await page.goto(
    `${baseUrl}/projects/20000000-0000-4000-8000-000000000001/list`,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "שיווק Q1" }),
  ).toBeVisible();
  // Past the loading skeleton: the seeded tasks are on screen.
  await expect(
    page.getByRole("link", { name: "מחקר מתחרים בשוק" }),
  ).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => document.fonts.ready);

  const built = await page.screenshot({
    path: testInfo.outputPath("06-board-list.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/06-board-list.png"),
  );
  const img = (b: Buffer) =>
    `<img style="width:720px;outline:1px dashed gray" src="data:image/png;base64,${b.toString("base64")}">`;
  await page.setViewportSize({ width: 1500, height: 520 });
  await page.setContent(
    `<body style="margin:0;font-family:sans-serif;padding:12px"><p>design | build</p><div style="display:flex;gap:12px">${img(design)}${img(built)}</div></body>`,
  );
  await page.screenshot({
    path: testInfo.outputPath("compare.png"),
    fullPage: true,
  });
});
