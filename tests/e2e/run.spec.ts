import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { signInWithMagicLink } from "../support/run-sign-in";

// The live run page end to end (issue #14) against a local Supabase stack:
// a step written to the database shows within a second without a reload, and
// "עצירה" stops the run. Works in its own throwaway project, task, agent and
// run, deleted afterwards. No model is called. Not run in CI.
//   NEXT_PUBLIC_SITE_URL=http://localhost:3114 pnpm dev --port 3114
//   BASE_URL=http://localhost:3114 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   pnpm exec playwright test tests/e2e/run.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3114";
const dbUrl = process.env.DATABASE_URL ?? "";
const SOLID = "10000000-0000-4000-8000-000000000001";
const DANA = "00000000-0000-4000-8000-000000000002";
const stamp = Date.now();
const projectName = `E2E ריצה ${stamp}`;

test.skip(!dbUrl, "DATABASE_URL is not set");
test.use({ viewport: { width: 1440, height: 900 } });

const sql = postgres(dbUrl || "postgres://unused", { prepare: false });
let runId = "";

test.beforeAll(async () => {
  const [project] = await sql<{ id: string }[]>`
    insert into public.projects (workspace_id, name, created_by)
    values (${SOLID}, ${projectName}, ${DANA}) returning id`;
  const [{ next }] = await sql<{ next: number }[]>`
    select coalesce(max(number), 0) + 1 as next from public.tasks
    where workspace_id = ${SOLID}`;
  const [task] = await sql<{ id: string }[]>`
    insert into public.tasks (workspace_id, project_id, number, title, status, created_by)
    values (${SOLID}, ${project!.id}, ${next!}, 'משימת ריצה לבדיקה', 'in_progress', ${DANA})
    returning id`;
  const [agent] = await sql<{ id: string }[]>`
    insert into public.agents (workspace_id, task_id, name, model, status, created_by)
    values (${SOLID}, ${task!.id}, 'סוכן בדיקה', 'Claude Sonnet', 'running', ${DANA})
    returning id`;
  const [run] = await sql<{ id: string }[]>`
    insert into public.agent_runs
      (workspace_id, task_id, agent_id, run_number, status, cost_usd, budget_usd, started_at, created_by)
    values (${SOLID}, ${task!.id}, ${agent!.id}, 1, 'running', 0.10, 1, now(), ${DANA})
    returning id`;
  runId = run!.id;
  await sql`
    insert into public.run_steps (workspace_id, run_id, seq, kind, content)
    values (${SOLID}, ${runId}, 1, 'thought', 'מתחיל לעבוד.')`;
});

test.afterAll(async () => {
  // Tasks, agents, runs and steps go with the project.
  await sql`delete from public.projects where name = ${projectName}`;
  await sql.end();
});

test("a new step shows live, and עצירה stops the run", async ({ page }) => {
  await signInWithMagicLink(page, baseUrl, "dana@example.com");
  await page.goto(`${baseUrl}/runs/${runId}`);
  const log = page.getByRole("list", { name: "צעדי הריצה" });
  await expect(log).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("צעד אחד · מתעדכן בזמן אמת")).toBeVisible();
  // In dev the API route compiles on first use; warm it so the timing below
  // measures realtime, then let the channel join before writing.
  expect((await page.request.get(`${baseUrl}/api/runs/${runId}`)).ok()).toBe(
    true,
  );
  await page.waitForTimeout(1500);

  // An agent step arrives: on screen within a second, no reload.
  await sql`
    insert into public.run_steps (workspace_id, run_id, seq, kind, tool_name, content)
    values (${SOLID}, ${runId}, 2, 'tool', 'web_search', 'web_search("מתחרים")')`;
  await sql`update public.agent_runs set cost_usd = 0.25 where id = ${runId}`;
  await expect(log.getByText('web_search("מתחרים")')).toBeVisible({
    timeout: 1000,
  });
  await expect(page.getByText("2 צעדים · מתעדכן בזמן אמת")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "עלות ושימוש" }).getByText("$0.25"),
  ).toBeVisible();

  await page.getByRole("button", { name: "עצירה" }).click();
  await expect(log.getByText("הריצה נעצרה ידנית")).toBeVisible();
  await expect(page.getByText("3 צעדים · נעצר")).toBeVisible();
  await expect(page.getByRole("button", { name: "עצירה" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "הרצה מחדש" })).toBeEnabled();

  const [row] = await sql<{ status: string; error: string }[]>`
    select status, error from public.agent_runs where id = ${runId}`;
  expect(row).toEqual({ status: "stopped", error: "stopped_by_user" });
});
