import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// The "new agent" wizard end to end (issue #12) against a local Supabase stack
// with the seed. A temporary project and task are created for the run and
// deleted afterwards (the agent and its run go with them):
// - the wizard opens from the task page and matches design/screenshots/08-create-agent.png;
// - "צור והפעל סוכן" saves the agent, assigns it, queues its first run and
//   opens /runs/<id>.
// No model is called: the run stays queued unless an Inngest dev server and an
// OpenRouter key are present. Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3112 pnpm dev --port 3112
//   BASE_URL=http://localhost:3112 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/create-agent.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3112";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
// דנה (admin); only links for this server's port count, so parallel runs on
// other ports cannot take this run's email.
const email = "dana@example.com";
const DANA = "00000000-0000-4000-8000-000000000002";
const SOLID = "10000000-0000-4000-8000-000000000001";

const stamp = Date.now();
const projectName = `E2E סוכן ${stamp}`;
const number = 800_000 + (stamp % 99_999);

test.skip(!dbUrl, "DATABASE_URL is not set");
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    const [p] = await sql`
      insert into public.projects (workspace_id, name, created_by)
      values (${SOLID}, ${projectName}, ${DANA}) returning id`;
    await sql`
      insert into public.tasks
        (workspace_id, project_id, number, title, status, priority, assignee_user_id, created_by)
      values
        (${SOLID}, ${p!.id}, ${number}, 'מחקר מתחרים בשוק', 'todo', 'medium', ${DANA}, ${DANA})`;
  } finally {
    await sql.end();
  }
});

test.afterAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    // Cascades to the task, its agent and the agent's runs.
    await sql`delete from public.projects where name = ${projectName}`;
  } finally {
    await sql.end();
  }
});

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
  const port = new URL(baseUrl).port;
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        for (const id of (await mailIds()).filter((m) => !seen.includes(m))) {
          const msg = (await (
            await fetch(`${mailpitUrl}/api/v1/message/${id}`)
          ).json()) as { HTML: string };
          const href = /href="([^"]+)"/
            .exec(msg.HTML)?.[1]
            ?.replaceAll("&amp;", "&");
          if (href && decodeURIComponent(href).includes(`localhost:${port}`)) {
            link = href;
          }
        }
        return link;
      },
      { timeout: 30_000 },
    )
    .toBeTruthy();
  await page.goto(link!);
  await expect(page).toHaveURL(`${baseUrl}/`);
}

test("the wizard creates the agent and starts its run", async ({
  page,
}, testInfo) => {
  await signIn(page);

  // Opened from the task page's "הוספת סוכן".
  await page.goto(`${baseUrl}/tasks/${number}`);
  await page
    .getByRole("link", { name: "הוספת סוכן" })
    .click({ timeout: 30_000 });
  await expect(page).toHaveURL(`${baseUrl}/tasks/${number}/agent/new`);
  const dialog = page.getByRole("dialog", {
    name: `סוכן חדש למשימה #${number}`,
  });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("9 מתוך 10")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  // Side by side with the design (design | build).
  const built = await page.screenshot({
    path: testInfo.outputPath("08-create-agent.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/08-create-agent.png"),
  );

  await dialog.getByLabel("מודל (דרך OpenRouter)").selectOption("GPT");
  await dialog.getByLabel("תקציב לריצה").fill("$2.00");
  await dialog.getByLabel("עומק סוכני משנה").selectOption("1");
  await dialog.getByRole("checkbox", { name: /web_search/ }).uncheck();
  await expect(dialog.getByText("8 מתוך 10")).toBeVisible();
  await dialog.getByRole("button", { name: "צור והפעל סוכן" }).click();

  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const runId = page.url().split("/").at(-1)!;

  const sql = postgres(dbUrl, { prepare: false });
  try {
    const [row] = await sql`
      select a.name, a.model, a.budget_usd::float8 as budget, a.max_depth,
             'web_search' = any(a.tools) as web, a.created_by,
             t.assignee_agent_id = a.id as assigned, t.assignee_user_id,
             r.status as run_status, r.trigger
      from public.agent_runs r
      join public.agents a on a.id = r.agent_id
      join public.tasks t on t.id = a.task_id
      where r.id = ${runId}`;
    expect(row).toMatchObject({
      name: "סוכן מחקר",
      model: "GPT",
      budget: 2,
      max_depth: 1,
      web: false,
      created_by: DANA,
      assigned: true,
      assignee_user_id: null,
      trigger: "assigned",
    });
    // Queued, or already picked up when an Inngest dev server is running.
    expect(["queued", "running", "failed"]).toContain(row!.run_status);
  } finally {
    await sql.end();
  }

  // The task now has its agent, so the wizard sends people back to the task.
  await page.goto(`${baseUrl}/tasks/${number}/agent/new`);
  await expect(page).toHaveURL(`${baseUrl}/tasks/${number}`, {
    timeout: 30_000,
  });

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
