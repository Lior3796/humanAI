import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// Signs in as the seeded user ליאור (magic link from Mailpit), opens the board,
// screenshots it at 1440x900, the size of design/screenshots/05-board-kanban.png, and
// saves a side-by-side page (design | build) to compare by eye. Needs the local
// Supabase stack with the seed and the dev server:
//   NEXT_PUBLIC_SITE_URL=http://localhost:3109 pnpm dev --port 3109
//   BASE_URL=http://localhost:3109 pnpm exec playwright test tests/visual/board.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3109";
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

/**
 * The magic link sent after `seen` that redirects to this test's server.
 * Other runs (other ports) may sign the same user in at the same time.
 */
async function waitForLink(seen: string[]): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        for (const id of (await mailIds()).filter((m) => !seen.includes(m))) {
          const message = (await (
            await fetch(`${mailpitUrl}/api/v1/message/${id}`)
          ).json()) as { HTML: string };
          const href = /href="([^"]+)"/
            .exec(message.HTML)?.[1]
            ?.replaceAll("&amp;", "&");
          if (href && decodeURIComponent(href).includes(baseUrl)) {
            link = href;
            return true;
          }
        }
        return false;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  return link!;
}

test("kanban board next to its design screenshot", async ({
  page,
}, testInfo) => {
  const seen = await mailIds();
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await expect(page.getByText(/שלחנו קישור כניסה/)).toBeVisible();

  await page.goto(await waitForLink(seen));
  await expect(page).toHaveURL(`${baseUrl}/`);
  // The sidebar link goes through /board to the first project, שיווק Q1.
  await page.goto(`${baseUrl}/board`);
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}\/board$/, {
    timeout: 30_000,
  });
  await expect(
    page.getByRole("heading", { level: 1, name: "שיווק Q1" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: /#142/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const built = await page.screenshot({
    path: testInfo.outputPath("05-board-kanban.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/05-board-kanban.png"),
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
