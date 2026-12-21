import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Onboarding end to end (issue #6) against a local Supabase stack: a new user
// creates a workspace and invites two people; one invitee follows the email
// link and joins. Also saves a 1440x900 screenshot of the invite step next to
// design/screenshots/02-onboarding.png. Not run in CI (no Supabase there).
//   NEXT_PUBLIC_SITE_URL=http://localhost:3116 pnpm dev --port 3116
//   BASE_URL=http://localhost:3116 \
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   MAILPIT_URL=http://127.0.0.1:54324 \
//   pnpm exec playwright test tests/e2e/onboarding.spec.ts
const baseUrl = process.env.BASE_URL ?? "http://localhost:3116";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const dbUrl = process.env.DATABASE_URL ?? "";

test.skip(!dbUrl, "DATABASE_URL is not set");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

const stamp = Date.now();
const owner = `owner-${stamp}@example.com`;
const dana = `dana-${stamp}@example.com`;
const yoni = `yoni-${stamp}@example.com`;
const workspaceName = `E2E ${stamp}`;

/** The newest email to `email` that is not in `seen`; returns its link. */
const seen: string[] = [];
async function waitForLink(email: string): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const res = await fetch(
          `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
        );
        const body = (await res.json()) as { messages?: { ID: string }[] };
        id = body.messages?.find((m) => !seen.includes(m.ID))?.ID;
        return id;
      },
      { timeout: 20_000 },
    )
    .toBeTruthy();
  seen.push(id!);
  const res = await fetch(`${mailpitUrl}/api/v1/message/${id}`);
  const message = (await res.json()) as { HTML: string };
  const href = /href="([^"]+)"/.exec(message.HTML)?.[1];
  expect(href, "link in the email").toBeTruthy();
  return href!.replaceAll("&amp;", "&");
}

async function signIn(page: Page, email: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await expect(page.getByText(/שלחנו קישור כניסה/)).toBeVisible();
  await page.goto(await waitForLink(email));
}

test("new user creates a workspace, invites the team, lands on the dashboard", async ({
  page,
}, testInfo) => {
  await signIn(page, owner);
  await expect(page).toHaveURL(`${baseUrl}/onboarding`);

  // Step 1: the name is required.
  await page.getByRole("button", { name: "המשך להזמנת חברים" }).click();
  await expect(page.getByText("השם חסר. הוסף שם כדי להמשיך.")).toBeVisible();
  await page.getByLabel("שם ה-workspace").fill(workspaceName);
  await page.screenshot({ path: testInfo.outputPath("02-step-1.png") });
  await page.getByRole("button", { name: "המשך להזמנת חברים" }).click();

  // Step 2, the designed screen.
  await expect(
    page.getByRole("heading", { name: "מי עובד איתך?" }),
  ).toBeVisible();
  const emails = page.getByLabel("אימייל");
  const roles = page.getByLabel("תפקיד");
  await expect(emails).toHaveCount(3);

  // Same values as the design screenshot, for the side-by-side.
  await emails.nth(0).fill("dana@solid.co.il");
  await roles.nth(0).selectOption("admin");
  await emails.nth(1).fill("yoni@solid.co.il");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  const built = await page.screenshot({
    path: testInfo.outputPath("02-onboarding.png"),
  });
  const design = readFileSync(
    join(process.cwd(), "design/screenshots/02-onboarding.png"),
  );
  const img = (b: Buffer) =>
    `<img style="width:720px;outline:1px dashed gray" src="data:image/png;base64,${b.toString("base64")}">`;
  const sideBySide = await page.context().newPage();
  await sideBySide.setViewportSize({ width: 1500, height: 520 });
  await sideBySide.setContent(
    `<body style="margin:0;font-family:sans-serif;padding:12px"><p>design | build</p><div style="display:flex;gap:12px">${img(design)}${img(built)}</div></body>`,
  );
  await sideBySide.screenshot({
    path: testInfo.outputPath("side-by-side.png"),
    fullPage: true,
  });
  await sideBySide.close();

  // A bad address is rejected by the server action, the rows are kept.
  await emails.nth(0).fill("not-an-email");
  await page.getByRole("button", { name: "המשך לפרויקט ראשון" }).click();
  await expect(page.getByText(/כתובת אימייל לא תקינה/)).toBeVisible();
  await expect(emails.nth(0)).toHaveAttribute("aria-invalid", "true");

  // "עוד חבר" adds a row.
  await page.getByRole("button", { name: "עוד חבר" }).click();
  await expect(emails).toHaveCount(4);

  // Real invitees for this run.
  await emails.nth(0).fill(dana);
  await emails.nth(1).fill(yoni);
  await page.getByRole("button", { name: "המשך לפרויקט ראשון" }).click();
  await expect(page).toHaveURL(`${baseUrl}/`);

  const sql = postgres(dbUrl, { prepare: false });
  try {
    const rows = await sql`
      select w.name, m.role, u.email
      from public.workspaces w
      join public.members m on m.workspace_id = w.id
      join auth.users u on u.id = m.user_id
      where w.name = ${workspaceName}`;
    expect(rows).toEqual([
      { name: workspaceName, role: "owner", email: owner },
    ]);
    const invites = await sql`
      select i.email, i.role from public.invitations i
      join public.workspaces w on w.id = i.workspace_id
      where w.name = ${workspaceName} order by i.email`;
    expect(invites).toEqual([
      { email: dana, role: "admin" },
      { email: yoni, role: "member" },
    ]);
  } finally {
    await sql.end();
  }
});

test("an invitee follows the email link and joins the workspace", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto(await waitForLink(dana));
  await expect(page).toHaveURL(`${baseUrl}/`, { timeout: 15_000 });

  const sql = postgres(dbUrl, { prepare: false });
  try {
    const rows = await sql`
      select m.role, i.accepted_at is not null as accepted
      from public.members m
      join public.workspaces w on w.id = m.workspace_id
      join auth.users u on u.id = m.user_id
      join public.invitations i on i.workspace_id = w.id and i.email = u.email
      where w.name = ${workspaceName} and u.email = ${dana}`;
    expect(rows).toEqual([{ role: "admin", accepted: true }]);
  } finally {
    await sql.end();
  }
});

test("an invitee who signs in from /login also joins", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, yoni);
  await expect(page).toHaveURL(`${baseUrl}/`);
});

test("skip creates the workspace without invitations", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  const solo = `solo-${stamp}@example.com`;
  await signIn(page, solo);
  await expect(page).toHaveURL(`${baseUrl}/onboarding`);
  await page.getByLabel("שם ה-workspace").fill(`Solo ${stamp}`);
  await page.getByLabel("שם ה-workspace").press("Enter");
  await page.getByLabel("אימייל").first().fill("someone@example.com");
  await page.getByRole("button", { name: "דלג" }).click();
  await expect(page).toHaveURL(`${baseUrl}/`);

  const sql = postgres(dbUrl, { prepare: false });
  try {
    const [row] = await sql`
      select count(i.id)::int as invites, count(distinct m.id)::int as members
      from public.workspaces w
      join public.members m on m.workspace_id = w.id
      left join public.invitations i on i.workspace_id = w.id
      where w.name = ${`Solo ${stamp}`}`;
    expect(row).toEqual({ invites: 0, members: 1 });
  } finally {
    await sql.end();
  }
});
