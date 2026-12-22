import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { signInWithMagicLink } from "../support/run-sign-in";

// Signs in as the seeded admin דנה, opens run #3 of סוכן מחקר on task #142,
// screenshots it at 1440x900, the size of design/screenshots/09-agent-run.png,
// and saves a side-by-side page (design | build). Needs the local Supabase
// stack with the seed and the dev server:
//   NEXT_PUBLIC_SITE_URL=http://localhost:3114 pnpm dev --port 3114
//   BASE_URL=http://localhost:3114 pnpm exec playwright test tests/visual/run.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3114";
const RUN = "50000000-0000-4000-8000-000000000142";

test.use({ viewport: { width: 1440, height: 900 } });

test("agent run next to its design screenshot", async ({ page }, testInfo) => {
  await signInWithMagicLink(page, baseUrl, "dana@example.com");
  await page.goto(`${baseUrl}/runs/${RUN}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "ריצה #3 · סוכן מחקר" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("list", { name: "צעדי הריצה" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const built = await page.screenshot({
    path: testInfo.outputPath("09-agent-run.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/09-agent-run.png"),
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
