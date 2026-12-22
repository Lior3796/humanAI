import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// Signs in as the seeded user ליאור (magic link from Mailpit), opens /approvals,
// screenshots it at 1440x900, the size of design/screenshots/11-approvals.png, and
// saves a side-by-side page (design | build) to compare by eye. Needs the local
// Supabase stack with the seed and the dev server:
//   NEXT_PUBLIC_SITE_URL=http://localhost:3116 pnpm dev --port 3116
//   BASE_URL=http://localhost:3116 pnpm exec playwright test tests/visual/approvals.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3116";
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

test("approvals queue next to its design screenshot", async ({
  page,
}, testInfo) => {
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
  await page.goto(`${baseUrl}/approvals`);
  await expect(
    page.getByRole("heading", { level: 1, name: "תור אישורים" }),
  ).toBeVisible();
  // Past the loading skeleton: the seeded requests are on screen.
  await expect(page.getByRole("article", { name: /סוכן תוכן/ })).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => document.fonts.ready);

  const built = await page.screenshot({
    path: testInfo.outputPath("11-approvals.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/11-approvals.png"),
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
