import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";

// Task detail end to end (issue #11) against a local Supabase stack with the
// seed. A temporary project and task are created for the run (so the seeded
// board stays as it is) and deleted afterwards:
// - every inline field is saved and is still there after a reload;
// - a comment written in one tab shows in another tab without a reload.
// Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3111 pnpm dev --port 3111
//   BASE_URL=http://localhost:3111 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/task-detail.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3111";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
// דנה (admin): other e2e runs sign in as ליאור and may race for the same inbox.
const email = "dana@example.com";
const LIOR = "00000000-0000-4000-8000-000000000001";
const SOLID = "10000000-0000-4000-8000-000000000001";

const stamp = Date.now();
const projectName = `E2E משימה ${stamp}`;
// Far above the seeded numbers (#1 to #159).
const number = 900_000 + (stamp % 99_999);

test.skip(!dbUrl, "DATABASE_URL is not set");
test.use({ viewport: { width: 1440, height: 1010 } });

test.beforeAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    const [p] = await sql`
      insert into public.projects (workspace_id, name, created_by)
      values (${SOLID}, ${projectName}, ${LIOR}) returning id`;
    await sql`
      insert into public.tasks
        (workspace_id, project_id, number, title, status, priority, assignee_user_id, created_by)
      values
        (${SOLID}, ${p!.id}, ${number}, 'משימת בדיקה', 'todo', 'medium', ${LIOR}, ${LIOR})`;
  } finally {
    await sql.end();
  }
});

test.afterAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    // Cascades to the task and its comments.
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

async function signedInPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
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
  return page;
}

async function openTask(page: Page) {
  await page.goto(`${baseUrl}/tasks/${number}`);
  await expect(page.getByRole("article")).toBeVisible({ timeout: 30_000 });
}

test.describe.configure({ mode: "serial" });

test("every inline field is saved and survives a reload", async ({
  browser,
}) => {
  const page = await signedInPage(browser);
  await openTask(page);
  const drawer = page.getByRole("article");

  // Each edit is one PATCH; wait for that field's own response before the
  // next edit, so the reload below never cuts off a save.
  const saved = (field: string) =>
    page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/tasks/${number}`) &&
        r.request().method() === "PATCH" &&
        (r.request().postData() ?? "").includes(`"${field}"`),
    );

  let done = saved("title");
  await drawer.getByRole("button", { name: "משימת בדיקה" }).click();
  await drawer.getByLabel("כותרת המשימה").fill("משימת בדיקה מעודכנת");
  await drawer.getByLabel("כותרת המשימה").press("Enter");
  await done;

  done = saved("description");
  await drawer.getByRole("button", { name: "הוספת תיאור" }).click();
  await drawer.getByLabel("תיאור המשימה").fill("תיאור מהבדיקה");
  await drawer.getByLabel("תיאור המשימה").blur();
  await done;

  done = saved("status");
  await drawer.getByLabel("סטטוס").selectOption("in_progress");
  await done;

  done = saved("assignee");
  await drawer.getByLabel("מבצע").selectOption({ label: "יוני" });
  await done;

  done = saved("priority");
  await drawer.getByLabel("עדיפות").selectOption("high");
  await done;

  done = saved("dueDate");
  await drawer.getByRole("button", { name: "ללא" }).click();
  await drawer.getByLabel("יעד").fill("2027-03-15");
  await drawer.getByLabel("יעד").press("Enter");
  await done;

  await page.reload();
  await expect(page.getByRole("article")).toBeVisible({ timeout: 30_000 });
  await expect(
    drawer.getByRole("heading", { level: 2, name: "משימת בדיקה מעודכנת" }),
  ).toBeVisible();
  await expect(drawer.getByText("תיאור מהבדיקה")).toBeVisible();
  await expect(drawer.getByLabel("סטטוס")).toHaveValue("in_progress");
  await expect(drawer.getByLabel("עדיפות")).toHaveValue("high");
  await expect(drawer.getByLabel("מבצע").locator("option:checked")).toHaveText(
    "יוני",
  );
  await expect(drawer.getByRole("button", { name: "15.03" })).toBeVisible();
});

test("a new comment shows in another tab in real time", async ({ browser }) => {
  const writer = await signedInPage(browser);
  const reader = await signedInPage(browser);
  await openTask(writer);
  await openTask(reader);
  // Give the reader's Realtime channel a moment to join.
  await reader.waitForTimeout(1_500);

  const text = `תגובה בזמן אמת ${stamp}`;
  await writer.getByLabel("תגובה").fill(text);
  await writer.getByRole("button", { name: "שליחה" }).click();
  await expect(writer.getByText(text)).toBeVisible();
  // No reload in the reader tab.
  await expect(reader.getByText(text)).toBeVisible({ timeout: 10_000 });
});
