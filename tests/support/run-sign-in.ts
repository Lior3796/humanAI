import { expect, type Page } from "@playwright/test";

const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type Mail = { ID: string };

async function mailIds(email: string): Promise<string[]> {
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: Mail[] };
  return (body.messages ?? []).map((m) => m.ID);
}

async function linkFor(id: string): Promise<string | null> {
  const res = await fetch(`${mailpitUrl}/api/v1/message/${id}`);
  const message = (await res.json()) as { HTML: string };
  const href = /href="([^"]+)"/.exec(message.HTML)?.[1];
  return href ? href.replaceAll("&amp;", "&") : null;
}

/**
 * Signs in with a magic link from Mailpit. Other test runs may sign the same
 * user in at the same time on other ports, so only a new link that returns to
 * `baseUrl` is used.
 */
export async function signInWithMagicLink(
  page: Page,
  baseUrl: string,
  email: string,
  /** Where the link lands: "/", or "/onboarding" without a workspace. */
  landsOn = "/",
) {
  const seen = await mailIds(email);
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("אימייל").fill(email);
  await page.getByRole("button", { name: "שלח קישור כניסה" }).click();
  await expect(page.getByText(/שלחנו קישור כניסה/)).toBeVisible();

  const port = new URL(baseUrl).port;
  let link: string | null = null;
  await expect
    .poll(
      async () => {
        for (const id of await mailIds(email)) {
          if (seen.includes(id)) continue;
          seen.push(id);
          const href = await linkFor(id);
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
  await expect(page).toHaveURL(`${baseUrl}${landsOn}`, { timeout: 30_000 });
}
