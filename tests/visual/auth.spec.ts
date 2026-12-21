import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "@playwright/test";

// Screenshots /login at 1440x900, the size of design/screenshots/01-auth.png,
// and saves a side-by-side page (design | build) to compare by eye. Run with
// the dev server up:
//   pnpm dev --port 3105
//   BASE_URL=http://localhost:3105 pnpm exec playwright test tests/visual/auth.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3105";

test.use({ viewport: { width: 1440, height: 900 } });

test("login screen next to its design screenshot", async ({
  page,
}, testInfo) => {
  await page.goto(`${baseUrl}/login`);
  await page.evaluate(() => document.fonts.ready);
  const built = await page.screenshot({
    path: testInfo.outputPath("01-auth.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/01-auth.png"),
  );
  const img = (b: Buffer) =>
    `<img style="width:720px;outline:1px dashed gray" src="data:image/png;base64,${b.toString("base64")}">`;
  await page.setViewportSize({ width: 1500, height: 520 });
  await page.setContent(
    `<body style="margin:0;font-family:sans-serif;padding:12px"><p>design | build</p><div style="display:flex;gap:12px">${img(design)}${img(built)}</div></body>`,
  );
  await page.screenshot({
    path: testInfo.outputPath("side-by-side.png"),
    fullPage: true,
  });
});
