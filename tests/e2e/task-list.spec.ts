import { expect, test, type Page } from "@playwright/test";

// List view end to end (issue #10) against a local Supabase stack with the
// seed: ליאור opens שיווק Q1 as a list and sorts by every column, both ways.
// Reads only. Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3110 pnpm dev --port 3110
//   BASE_URL=http://localhost:3110 pnpm exec playwright test tests/e2e/task-list.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3110";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const email = "lior@example.com";
const Q1 = "20000000-0000-4000-8000-000000000001";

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

/** Task numbers of the table's rows, top to bottom. */
const numbers = (page: Page) =>
  page
    .getByRole("table", { name: "משימות" })
    .locator("tbody tr td:nth-child(2)")
    .allTextContents();

test("sorting by every column works", async ({ page }) => {
  await signIn(page);
  await page.goto(`${baseUrl}/projects/${Q1}/list`);
  await expect(
    page.getByRole("link", { name: "מחקר מתחרים בשוק" }),
  ).toBeVisible({ timeout: 30_000 });

  // Default: due date, done last.
  expect(await numbers(page)).toEqual([
    "#138",
    "#142",
    "#147",
    "#149",
    "#150",
    "#151",
    "#153",
    "#155",
    "#139",
    "#140",
  ]);

  const expected: Record<string, [string, string]> = {
    // header: [first row ascending, first row descending]
    "#": ["#138", "#155"],
    משימה: ["#147", "#150"],
    מבצע: ["#140", "#147"],
    סטטוס: ["#150", "#139"],
    עדיפות: ["#149", "#138"],
    יעד: ["#138", "#153"],
    "עלות AI": ["#151", "#147"],
  };
  for (const [header, [asc, desc]] of Object.entries(expected)) {
    // In the table: the top bar has a "משימה" button too.
    const button = page
      .getByRole("table")
      .getByRole("button", { name: header, exact: true });
    // A header that is already sorted ascending (יעד) flips on the first click.
    const th = button.locator("xpath=..");
    if ((await th.getAttribute("aria-sort")) !== "ascending") {
      await button.click();
    }
    await expect(th).toHaveAttribute("aria-sort", "ascending");
    expect((await numbers(page))[0], `${header} ascending`).toBe(asc);
    await button.click();
    await expect(th).toHaveAttribute("aria-sort", "descending");
    expect((await numbers(page))[0], `${header} descending`).toBe(desc);
  }
});
