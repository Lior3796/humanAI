import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// Screenshots every base component on /dev/components at 2x, the scale of
// design/components/*.png, and saves a side-by-side page (design | build)
// to compare by eye. Run from the repo root with the dev server up:
//   pnpm dev --port 3102
//   BASE_URL=http://localhost:3102 pnpm exec playwright test tests/visual
const baseUrl = process.env.BASE_URL ?? "http://localhost:3102";
const designDir = join(process.cwd(), "design/components");
const names = [
  "button",
  "button-signal",
  "badge",
  "avatar",
  "field",
  "task-card",
] as const;

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

test("base components next to their design screenshots", async ({
  page,
}, testInfo) => {
  await page.goto(`${baseUrl}/dev/components`);
  await page.evaluate(() => document.fonts.ready);

  const rows: string[] = [];
  for (const name of names) {
    const el = page.locator(`[data-preview="${name}"]`);
    await expect(el).toBeVisible();
    const built = await el.screenshot({
      path: testInfo.outputPath(`${name}.png`),
    });
    const design = readFileSync(join(designDir, `${name}.png`));
    const img = (b: Buffer) =>
      `<img style="align-self:flex-start;outline:1px dashed gray" src="data:image/png;base64,${b.toString("base64")}">`;
    rows.push(
      `<h3>${name}</h3><div style="display:flex;gap:24px">${img(design)}${img(built)}</div>`,
    );
  }

  await page.setContent(
    `<body style="font-family:sans-serif;padding:24px"><p>design | build</p>${rows.join("")}</body>`,
  );
  await page.screenshot({
    path: testInfo.outputPath("side-by-side.png"),
    fullPage: true,
  });
});
