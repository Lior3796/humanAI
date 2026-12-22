import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Agent tree end to end (issue #15) against a local Supabase stack with the
// seed. Signs in once as ליאור (magic links are rate limited), then:
// - screenshots #142's tree at 1440x900 next to design/screenshots/10-agent-tree.png
// - clicks a node and lands on that agent's run
// - stops a whole tree. That one uses a throwaway task, agent tree and runs
//   made here and deleted afterwards, so the seeded #142 tree is never touched.
// Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3115 pnpm dev --port 3115
//   BASE_URL=http://localhost:3115 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/agent-tree.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3115";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
const email = "lior@example.com";
const LIOR = "00000000-0000-4000-8000-000000000001";
const SOLID = "10000000-0000-4000-8000-000000000001";
const PROJECT = "20000000-0000-4000-8000-000000000001";
const stamp = Date.now();

test.skip(!dbUrl, "DATABASE_URL is not set");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

let page: Page;
let throwawayTask: { id: string; number: number } | undefined;

/** Ids of messages to ליאור whose link points at this server's port. */
async function mailIds(): Promise<string[]> {
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: { ID: string }[] };
  return (body.messages ?? []).map((m) => m.ID);
}

async function linkFor(id: string): Promise<string | undefined> {
  const message = (await (
    await fetch(`${mailpitUrl}/api/v1/message/${id}`)
  ).json()) as { HTML: string };
  const href = /href="([^"]+)"/
    .exec(message.HTML)?.[1]
    ?.replaceAll("&amp;", "&");
  // Other agents sign ליאור in on other ports at the same time.
  return href && decodeURIComponent(href).includes(baseUrl) ? href : undefined;
}

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  const seen = await mailIds();
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await expect(page.getByText(/שלחנו קישור כניסה/)).toBeVisible();
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        for (const id of (await mailIds()).filter((m) => !seen.includes(m))) {
          link = await linkFor(id);
          if (link) return link;
        }
        return undefined;
      },
      { timeout: 30_000 },
    )
    .toBeTruthy();
  await page.goto(link!);
  await expect(page).toHaveURL(`${baseUrl}/`);
});

test.afterAll(async () => {
  if (!throwawayTask) return;
  const sql = postgres(dbUrl, { prepare: false });
  try {
    const id = throwawayTask.id;
    await sql`delete from public.run_steps where run_id in (select r.id from public.agent_runs r where r.task_id = ${id})`;
    await sql`delete from public.agent_runs where task_id = ${id} and parent_run_id is not null`;
    await sql`delete from public.agent_runs where task_id = ${id}`;
    await sql`delete from public.agents where task_id = ${id} and parent_agent_id is not null`;
    await sql`delete from public.agents where task_id = ${id}`;
    await sql`delete from public.tasks where id = ${id}`;
  } finally {
    await sql.end();
  }
});

test("#142's tree next to its design screenshot", async ({}, testInfo) => {
  await page.goto(`${baseUrl}/tasks/142/agents`);
  await expect(
    page.getByRole("heading", { level: 1, name: "עץ סוכנים · משימה #142" }),
  ).toBeVisible({ timeout: 30_000 });
  for (const name of [
    "סוכן מחקר",
    "איסוף רשימה",
    "השוואת מחירים",
    "סקירת פיצ׳רים",
    "ניתוח מחירונים",
  ]) {
    await expect(
      page.getByRole("link", { name: `${name}: פתיחת הריצה` }),
    ).toBeVisible();
  }
  await expect(page.getByText("עומק 2 מתוך 3 מותרים")).toBeVisible();
  await expect(page.getByText("$0.84 מתוך $3.00")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const built = await page.screenshot({
    path: testInfo.outputPath("10-agent-tree.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/10-agent-tree.png"),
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
});

test("clicking a node opens that agent's run", async () => {
  await page.goto(`${baseUrl}/tasks/142/agents`);
  await page.getByRole("link", { name: "ניתוח מחירונים: פתיחת הריצה" }).click();
  await expect(page).toHaveURL(
    `${baseUrl}/runs/50000000-0000-4000-8000-000000014221`,
  );
});

test("עצירת כל העץ stops every live run of a tree", async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    // A throwaway task with a main agent, one sub-agent and two live runs.
    const [{ next }] = await sql<{ next: number }[]>`
      select coalesce(max(number), 0) + 1 as next from public.tasks
      where workspace_id = ${SOLID}`;
    const [task] = await sql<{ id: string; number: number }[]>`
      insert into public.tasks (workspace_id, project_id, number, title, status, created_by)
      values (${SOLID}, ${PROJECT}, ${next}, ${`E2E עץ ${stamp}`}, 'in_progress', ${LIOR})
      returning id, number`;
    throwawayTask = task;
    const [main] = await sql<{ id: string }[]>`
      insert into public.agents (workspace_id, task_id, name, model, status, created_by)
      values (${SOLID}, ${task!.id}, 'סוכן ראשי E2E', 'Claude Sonnet', 'running', ${LIOR})
      returning id`;
    const [sub] = await sql<{ id: string }[]>`
      insert into public.agents (workspace_id, task_id, parent_agent_id, name, model, depth, status, created_by)
      values (${SOLID}, ${task!.id}, ${main!.id}, 'סוכן משנה E2E', 'Claude Sonnet', 1, 'running', ${LIOR})
      returning id`;
    const [mainRun] = await sql<{ id: string }[]>`
      insert into public.agent_runs (workspace_id, task_id, agent_id, run_number, status, cost_usd, started_at, created_by)
      values (${SOLID}, ${task!.id}, ${main!.id}, 1, 'running', 0.10, now(), ${LIOR})
      returning id`;
    await sql`
      insert into public.agent_runs (workspace_id, task_id, agent_id, parent_run_id, run_number, status, cost_usd, started_at, created_by)
      values (${SOLID}, ${task!.id}, ${sub!.id}, ${mainRun!.id}, 1, 'running', 0.05, now(), ${LIOR})`;
  } finally {
    await sql.end();
  }

  await page.goto(`${baseUrl}/tasks/${throwawayTask!.number}/agents`);
  await expect(page.getByText("$0.15 מתוך $3.00")).toBeVisible({
    timeout: 30_000,
  });
  const stop = page.getByRole("button", { name: "עצירת כל העץ" });
  await expect(stop).toBeEnabled();
  await stop.click();

  // Both nodes show "נעצר" and the button turns off.
  await expect(
    page.getByRole("link", { name: "סוכן ראשי E2E: פתיחת הריצה" }),
  ).toContainText("נעצר");
  await expect(
    page.getByRole("link", { name: "סוכן משנה E2E: פתיחת הריצה" }),
  ).toContainText("נעצר");
  await expect(stop).toBeDisabled();

  const check = postgres(dbUrl, { prepare: false });
  try {
    const runs = await check<{ status: string; error: string | null }[]>`
      select status, error from public.agent_runs
      where task_id = ${throwawayTask!.id} order by cost_usd desc`;
    expect(runs).toEqual([
      { status: "stopped", error: "stopped_by_user" },
      { status: "stopped", error: "stopped_by_user" },
    ]);
  } finally {
    await check.end();
  }
});
