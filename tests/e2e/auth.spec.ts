import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

// End-to-end magic-link login and logout against a local Supabase stack.
// Not run in CI (no Supabase there). Run it locally with the app and Supabase up:
//   pnpm dev --port 3105            (with .env.local pointing at local Supabase)
//   BASE_URL=http://localhost:3105 \
//   SUPABASE_URL=http://127.0.0.1:54321 \
//   SUPABASE_SERVICE_ROLE_KEY=<"Secret key" / service_role from `supabase status`> \
//   MAILPIT_URL=http://127.0.0.1:54324 \
//   pnpm exec playwright test tests/e2e
// The service-role key is used only to add a `members` row for step 5.
const baseUrl = process.env.BASE_URL ?? "http://localhost:3105";
const supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

test.skip(!serviceKey, "SUPABASE_SERVICE_ROLE_KEY is not set");
test.describe.configure({ mode: "serial" });

type MailSummary = { ID: string };

async function mailIds(email: string): Promise<string[]> {
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: MailSummary[] };
  return (body.messages ?? []).map((m) => m.ID);
}

/** Waits for a new email to `email` (not in `seen`) and returns its link. */
async function waitForMagicLink(email: string, seen: string[]) {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        id = (await mailIds(email)).find((m) => !seen.includes(m));
        return id;
      },
      { timeout: 20_000 },
    )
    .toBeTruthy();
  const res = await fetch(`${mailpitUrl}/api/v1/message/${id}`);
  const message = (await res.json()) as { HTML: string; Text: string };
  const href = /href="([^"]+)"/.exec(message.HTML)?.[1];
  expect(href, "magic link in the email").toBeTruthy();
  return { id: id!, link: href!.replaceAll("&amp;", "&") };
}

async function requestLink(page: Page, email: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await expect(page.getByText(/שלחנו קישור כניסה/)).toBeVisible();
}

const email = `e2e-${Date.now()}@example.com`;
const seen: string[] = [];
let firstLink = "";

test("shows Hebrew errors for a bad email and a bad link", async ({ page }) => {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill("not-an-email");
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await expect(page.getByText("כתובת האימייל לא תקינה")).toBeVisible();

  await page.goto(`${baseUrl}/auth/confirm?code=not-a-real-code`);
  await expect(page).toHaveURL(/\/login\?error=link_invalid/);
  await expect(page.getByText(/קישור הכניסה פג תוקף/)).toBeVisible();
});

test("new user: magic link lands on onboarding, then signs out", async ({
  page,
}) => {
  // 1-2. Enter an email, submit, read the link from Mailpit.
  await requestLink(page, email);
  const { id, link } = await waitForMagicLink(email, seen);
  seen.push(id);
  firstLink = link;

  // 3. No members row yet, so the link lands on onboarding.
  await page.goto(link);
  await expect(page).toHaveURL(`${baseUrl}/onboarding`);

  // Signed in: the app routes open.
  await page.goto(`${baseUrl}/projects`);
  await expect(page).toHaveURL(`${baseUrl}/projects`);

  // 4. Sign out from the sidebar and land on /login.
  await page.getByRole("button", { name: "יציאה" }).click();
  await expect(page).toHaveURL(`${baseUrl}/login`);

  // The app routes now redirect to /login.
  for (const path of ["/", "/projects", "/approvals", "/onboarding"]) {
    await page.goto(`${baseUrl}${path}`);
    await expect(page).toHaveURL(`${baseUrl}/login`);
  }

  // A used link is rejected with a Hebrew message.
  await page.goto(firstLink);
  await expect(page).toHaveURL(/\/login\?error=link_invalid/);
  await expect(page.getByText(/קישור הכניסה פג תוקף/)).toBeVisible();
});

test("existing user: with a members row, the link lands on the dashboard", async ({
  page,
}) => {
  // 5. Add a members row for the user, then log in again.
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: users, error } = await admin.auth.admin.listUsers();
  expect(error).toBeNull();
  const user = users.users.find((u) => u.email === email);
  expect(user, "user created by the first login").toBeTruthy();
  // members needs a workspace (schema from #4).
  const workspace = await admin
    .from("workspaces")
    .insert({ name: "E2E", slug: `e2e-${Date.now()}` })
    .select("id")
    .single();
  expect(workspace.error).toBeNull();
  const insert = await admin.from("members").insert({
    workspace_id: workspace.data!.id,
    user_id: user!.id,
    display_name: "E2E",
  });
  expect(insert.error).toBeNull();

  await requestLink(page, email);
  const { link } = await waitForMagicLink(email, seen);
  await page.goto(link);
  await expect(page).toHaveURL(`${baseUrl}/`);
  await expect(page.getByRole("button", { name: "יציאה" })).toBeVisible();
});
