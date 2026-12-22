import { expect, test } from "@playwright/test";
import postgres from "postgres";

// Approvals end to end (issue #16) against a local Supabase stack with the
// seed: ליאור approves the close request on #147 with a note, and the task,
// agent and run are updated. The seeded rows are restored afterwards, because
// other tests count pending approvals. Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3116 pnpm dev --port 3116
//   BASE_URL=http://localhost:3116 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/approvals.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3116";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";
const email = "lior@example.com";
const TASK_147 = "30000000-0000-4000-8000-000000000147";

test.skip(!dbUrl, "DATABASE_URL is not set");
test.use({ viewport: { width: 1440, height: 900 } });

type Snapshot = {
  approval: Record<string, unknown>;
  agent: Record<string, unknown>;
  run: Record<string, unknown>;
  task: Record<string, unknown>;
};
let snapshot: Snapshot | undefined;

/** The rows the decision changes, as they are now. */
async function readState(sql: postgres.Sql): Promise<Snapshot> {
  const [approval] = await sql`
    select id, status, decided_by, decided_at, note from public.approvals
    where task_id = ${TASK_147} and kind = 'complete_task'`;
  const [task] = await sql`
    select id, status, updated_at, assignee_agent_id from public.tasks
    where id = ${TASK_147}`;
  const [agent] = await sql`
    select id, status from public.agents where id = ${task!.assignee_agent_id}`;
  const [run] = await sql`
    select r.id, r.status, r.finished_at from public.agent_runs r
    join public.approvals p on p.run_id = r.id where p.id = ${approval!.id}`;
  return { approval: approval!, agent: agent!, run: run!, task: task! };
}

test.beforeAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    snapshot = await readState(sql);
    expect(snapshot.approval.status, "seeded #147 request").toBe("pending");
  } finally {
    await sql.end();
  }
});

test.afterAll(async () => {
  if (!snapshot) return;
  const { approval, agent, run, task } = snapshot;
  const sql = postgres(dbUrl, { prepare: false });
  try {
    await sql`update public.approvals set status = ${approval.status as string},
      decided_by = ${approval.decided_by as string | null},
      decided_at = ${approval.decided_at as Date | null},
      note = ${approval.note as string | null} where id = ${approval.id as string}`;
    await sql`update public.agents set status = ${agent.status as string}
      where id = ${agent.id as string}`;
    await sql`update public.agent_runs set status = ${run.status as string},
      finished_at = ${run.finished_at as Date | null} where id = ${run.id as string}`;
    await sql`update public.tasks set status = ${task.status as string},
      updated_at = ${task.updated_at as Date} where id = ${task.id as string}`;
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

test("approving a close request closes the task", async ({ page }) => {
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

  await page.goto(`${baseUrl}/approvals`);
  const item = page.getByRole("article", { name: /סוכן תוכן/ });
  await expect(item).toBeVisible({ timeout: 30_000 });
  await page
    .getByLabel("הערה לסוכן (נשלחת עם האישור או הדחייה)")
    .fill("מעולה, תודה");
  await item.getByRole("button", { name: "אישור" }).click();

  await expect(item).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^ממתינים · 2/ }),
  ).toBeVisible();

  const sql = postgres(dbUrl, { prepare: false });
  try {
    await expect
      .poll(async () => {
        const s = await readState(sql);
        return [
          s.approval.status,
          s.approval.note,
          s.task.status,
          s.agent.status,
          s.run.status,
        ];
      })
      .toEqual(["approved", "מעולה, תודה", "done", "done", "succeeded"]);
  } finally {
    await sql.end();
  }

  await page.reload();
  await page.getByRole("button", { name: /^אושרו היום/ }).click();
  await expect(
    page
      .getByRole("article", { name: /סוכן תוכן/ })
      .getByText("אושר ע״י ליאור"),
  ).toBeVisible({ timeout: 30_000 });
});
