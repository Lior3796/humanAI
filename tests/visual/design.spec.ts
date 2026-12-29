import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { signInWithMagicLink } from "../support/run-sign-in";
import { MAX_DIFF } from "./thresholds";

// Every screen of design/ against its screenshot: the share of pixels that
// differ must stay under that screen's limit in thresholds.ts. Needs the
// seeded local Supabase stack. Run with `pnpm test:visual`.
const baseUrl = process.env.BASE_URL ?? "http://localhost:3100";

/** A channel may differ by this much (of 255) before the pixel counts. */
const CHANNEL_TOLERANCE = 32;

type Screen = {
  name: keyof typeof MAX_DIFF;
  /** Seeded user to sign in as; none for the public screens. */
  user?: string;
  height?: number;
  open: (page: Page) => Promise<unknown>;
};

const visit = (page: Page, path: string) => page.goto(`${baseUrl}${path}`);
const heading = (page: Page, name: string, level = 1) =>
  expect(page.getByRole("heading", { level, name })).toBeVisible({
    timeout: 30_000,
  });
const shown = (page: Page, role: "table" | "article" | "dialog") =>
  expect(page.getByRole(role).first()).toBeVisible({ timeout: 30_000 });

/** A view of the seeded project שיווק Q1. */
async function openProject(page: Page, view: "board" | "list") {
  await visit(page, `/projects/20000000-0000-4000-8000-000000000001/${view}`);
  await heading(page, "שיווק Q1");
  await expect(
    page.getByRole("link", { name: /מחקר מתחרים בשוק/ }).first(),
  ).toBeVisible({ timeout: 30_000 });
}

const LIOR = "lior@example.com";
const DANA = "dana@example.com";
const RUN_142 = "50000000-0000-4000-8000-000000000142";

// A task without an agent for screen 08, in its own project.
const dbUrl = process.env.DATABASE_URL ?? "";
const SOLID = "10000000-0000-4000-8000-000000000001";
const DANA_ID = "00000000-0000-4000-8000-000000000002";
const projectName = `E2E עיצוב ${Date.now()}`;
const taskNumber = 900_000 + (Date.now() % 99_999);

test.skip(!dbUrl, "DATABASE_URL is not set");

test.beforeAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    const [project] = await sql`
      insert into public.projects (workspace_id, name, created_by)
      values (${SOLID}, ${projectName}, ${DANA_ID}) returning id`;
    await sql`
      insert into public.tasks
        (workspace_id, project_id, number, title, status, priority, created_by)
      values (${SOLID}, ${project!.id}, ${taskNumber}, 'מחקר מתחרים בשוק',
        'todo', 'medium', ${DANA_ID})`;
  } finally {
    await sql.end();
  }
});

test.afterAll(async () => {
  const sql = postgres(dbUrl, { prepare: false });
  try {
    await sql`delete from public.projects where name = ${projectName}`;
  } finally {
    await sql.end();
  }
});

const screens: Screen[] = [
  { name: "01-auth", open: (page) => visit(page, "/login") },
  {
    name: "02-onboarding",
    open: async (page) => {
      // A new user, on step 2 with the values the design shows.
      await signInWithMagicLink(
        page,
        baseUrl,
        `visual-${Date.now()}@example.com`,
        "/onboarding",
      );
      await page.getByLabel("שם ה-workspace").fill("SOLID");
      await page.getByRole("button", { name: "המשך להזמנת חברים" }).click();
      await heading(page, "מי עובד איתך?");
      await page.getByLabel("אימייל").nth(0).fill("dana@solid.co.il");
      await page.getByLabel("תפקיד").nth(0).selectOption("admin");
      await page.getByLabel("אימייל").nth(1).fill("yoni@solid.co.il");
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    },
  },
  {
    name: "03-dashboard",
    user: LIOR,
    open: (page) => heading(page, "בוקר טוב, ליאור"),
  },
  {
    name: "04-projects",
    user: LIOR,
    open: async (page) => {
      await visit(page, "/projects");
      await heading(page, "פרויקטים");
      await expect(
        page.getByRole("link", { name: /שיווק Q1/ }).first(),
      ).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    name: "05-board-kanban",
    user: LIOR,
    open: (page) => openProject(page, "board"),
  },
  {
    name: "06-board-list",
    user: LIOR,
    open: (page) => openProject(page, "list"),
  },
  {
    name: "07-task-detail",
    user: LIOR,
    height: 1010,
    open: async (page) => {
      await visit(page, "/tasks/142");
      await heading(page, "מחקר מתחרים בשוק", 2);
      await shown(page, "article");
    },
  },
  {
    name: "08-create-agent",
    user: DANA,
    open: async (page) => {
      // #142 already has an agent, so the wizard opens on a copy of it.
      await visit(page, `/tasks/${taskNumber}/agent/new`);
      await shown(page, "dialog");
    },
  },
  {
    name: "09-agent-run",
    user: DANA,
    open: async (page) => {
      await visit(page, `/runs/${RUN_142}`);
      await heading(page, "ריצה #3 · סוכן מחקר");
      await expect(
        page.getByRole("list", { name: "צעדי הריצה" }),
      ).toBeVisible();
    },
  },
  {
    name: "10-agent-tree",
    user: LIOR,
    open: async (page) => {
      await visit(page, "/tasks/142/agents");
      await expect(
        page.getByRole("link", { name: "ניתוח מחירונים: פתיחת הריצה" }),
      ).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    name: "11-approvals",
    user: LIOR,
    open: async (page) => {
      await visit(page, "/approvals");
      await heading(page, "תור אישורים");
      await shown(page, "article");
    },
  },
  {
    name: "12-agents",
    user: LIOR,
    open: async (page) => {
      await visit(page, "/agents");
      await heading(page, "סוכנים");
      await shown(page, "table");
    },
  },
  {
    name: "13-settings",
    user: LIOR,
    open: async (page) => {
      await visit(page, "/settings");
      await heading(page, "הגדרות Workspace");
      await expect(page.getByLabel("תפקיד: דנה")).toBeVisible({
        timeout: 30_000,
      });
    },
  },
  {
    name: "14-profile",
    user: LIOR,
    open: async (page) => {
      await visit(page, "/profile");
      await shown(page, "table");
    },
  },
];

/** Share of differing pixels, and a PNG that marks them in magenta. */
async function compare(page: Page, design: Buffer, built: Buffer) {
  const canvasPage = await page.context().newPage();
  const result = await canvasPage.evaluate(
    async ({ urls, tolerance }) => {
      const [a, b] = await Promise.all(
        urls.map(async (url) =>
          createImageBitmap(await (await fetch(url)).blob()),
        ),
      );
      const canvas = document.createElement("canvas");
      canvas.width = a!.width;
      canvas.height = a!.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const pixels = (image: ImageBitmap) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      };
      const before = pixels(a!);
      const after = pixels(b!);
      let differing = 0;
      for (let i = 0; i < before.data.length; i += 4) {
        const changed = [0, 1, 2].some(
          (c) => Math.abs(before.data[i + c]! - after.data[i + c]!) > tolerance,
        );
        if (!changed) continue;
        differing++;
        after.data.set([255, 0, 255, 255], i);
      }
      ctx.putImageData(after, 0, 0);
      return {
        ratio: differing / (canvas.width * canvas.height),
        diff: canvas.toDataURL("image/png").split(",")[1]!,
      };
    },
    {
      urls: [design, built].map(
        (png) => `data:image/png;base64,${png.toString("base64")}`,
      ),
      tolerance: CHANNEL_TOLERANCE,
    },
  );
  await canvasPage.close();
  return { ratio: result.ratio, diff: Buffer.from(result.diff, "base64") };
}

for (const { name, user, height = 900, open } of screens) {
  test(`${name} matches the design`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height });
    if (user) await signInWithMagicLink(page, baseUrl, user);
    await open(page);
    await page.evaluate(() => document.fonts.ready);

    const built = await page.screenshot({ animations: "disabled" });
    const design = readFileSync(
      join(process.cwd(), `design/screenshots/${name}.png`),
    );
    const { ratio, diff } = await compare(page, design, built);
    for (const [label, body] of Object.entries({ design, built, diff })) {
      await testInfo.attach(label, { body, contentType: "image/png" });
    }
    console.log(`visual ${name}: ${(ratio * 100).toFixed(2)}% differs`);
    expect(ratio).toBeLessThanOrEqual(MAX_DIFF[name]);
  });
}
