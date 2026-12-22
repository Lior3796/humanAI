import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Kanban board end to end (issue #9) against a local Supabase stack with the
// seed. Works in a throwaway project (created here, deleted afterwards), so
// the seeded board stays as it is: a mouse drag and a keyboard drag are saved
// and survive a reload, and a change in one tab shows in another (Realtime).
// Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3109 pnpm dev --port 3109
//   BASE_URL=http://localhost:3109 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/board.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3109";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
const email = "lior@example.com";
const projectName = `E2E לוח ${Date.now()}`;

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

async function signIn(page: Page) {
  const seen = await mailIds();
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await page.goto(await waitForLink(seen));
  await expect(page).toHaveURL(`${baseUrl}/`);
}

async function statusOf(title: string): Promise<string | undefined> {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    const [row] = await sql<{ status: string }[]>`
      select t.status from public.tasks t
      join public.projects p on p.id = t.project_id
      where p.name = ${projectName} and t.title = ${title}`;
    return row?.status;
  } finally {
    await sql.end();
  }
}

test.afterAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    await sql`delete from public.projects where name = ${projectName}`;
  } finally {
    await sql.end();
  }
});

const column = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const card = (page: Page, title: string) =>
  page.getByRole("link", { name: new RegExp(title) });

test("drag with mouse and keyboard, reload, and realtime", async ({
  page,
  context,
}) => {
  await signIn(page);

  // A fresh project with three cards in לביצוע, through the app's own API.
  const projectId = await page.evaluate(async (name) => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    return ((await res.json()) as { project: { id: string } }).project.id;
  }, projectName);
  await page.goto(`${baseUrl}/projects/${projectId}/board`);
  await expect(
    page.getByRole("heading", { level: 1, name: projectName }),
  ).toBeVisible({ timeout: 30_000 });

  for (const title of ["כרטיס א", "כרטיס ב", "כרטיס ג"]) {
    await page.getByRole("button", { name: "משימה", exact: true }).click();
    const input = page.getByLabel("כותרת המשימה");
    await input.fill(title);
    await input.press("Enter");
    // The first add also compiles the routes in dev.
    await expect(card(page, title)).toBeVisible({ timeout: 20_000 });
  }
  await expect(column(page, "לביצוע").getByRole("heading")).toHaveText(
    "לביצוע 3",
  );

  // Mouse: "כרטיס א" onto the empty בעבודה column.
  const from = await card(page, "כרטיס א").boundingBox();
  const to = await column(page, "בעבודה").boundingBox();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + from!.width / 2 - 20, from!.y + 20, {
    steps: 5,
  });
  await page.mouse.move(to!.x + to!.width / 2, to!.y + 60, { steps: 15 });
  await page.mouse.up();
  await expect(column(page, "בעבודה").getByRole("link")).toHaveCount(1);
  await expect.poll(() => statusOf("כרטיס א")).toBe("in_progress");

  // Keyboard: Space picks "כרטיס ב" up, an arrow moves it one column over
  // (left in RTL is the next column), Space drops it.
  const second = card(page, "כרטיס ב");
  await second.focus();
  await page.keyboard.press("Space");
  // Picked up: the screen reader live region now talks about the card.
  await expect(page.getByRole("status")).toContainText("כרטיס ב");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("status")).toContainText("(בעבודה)");
  await page.keyboard.press("Space");
  await expect.poll(() => statusOf("כרטיס ב")).toBe("in_progress");
  await expect(column(page, "בעבודה").getByRole("link")).toHaveCount(2);

  // Both moves survive a reload.
  await page.reload();
  await expect(column(page, "בעבודה").getByRole("link")).toHaveCount(2, {
    timeout: 30_000,
  });
  await expect(column(page, "לביצוע").getByRole("link")).toHaveCount(1);

  // Realtime: a second tab sees a move made in the first without reloading.
  const other = await context.newPage();
  await other.goto(`${baseUrl}/projects/${projectId}/board`);
  await expect(column(other, "בעבודה").getByRole("link")).toHaveCount(2, {
    timeout: 30_000,
  });
  // Give the Realtime channel a moment to join before the change.
  await other.waitForTimeout(1500);
  const third = card(page, "כרטיס ג");
  await third.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("status")).toContainText("(בעבודה)");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("status")).toContainText("ממתין לאישור");
  await page.keyboard.press("Space");
  await expect.poll(() => statusOf("כרטיס ג")).toBe("awaiting_approval");
  await expect(column(other, "ממתין לאישור").getByRole("link")).toHaveCount(1, {
    timeout: 5_000,
  });
});
