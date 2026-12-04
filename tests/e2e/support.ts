import { test as base, expect, type Locator, type Page } from "@playwright/test";

/**
 * Each test browses from its own client address.
 *
 * The app limits how many exchanges one address may create per hour, and the suite creates far
 * more than that. Rather than switch the limiter off for tests, every test presents a distinct
 * `X-Forwarded-For`, exactly as distinct visitors behind a proxy would, so the limiter stays on
 * and is exercised for real.
 */
export const test = base.extend({
  // Playwright calls this callback "use"; named differently so it is not mistaken for a React hook.
  context: async ({ context }, provide, testInfo) => {
    const unique = (testInfo.workerIndex * 1_000 + Math.floor(Math.random() * 1_000)) % 65_536;
    await context.setExtraHTTPHeaders({
      "x-forwarded-for": `198.51.${unique >> 8}.${unique & 255}`,
    });
    await provide(context);
  },
});

export { expect };

/** Creates an exchange from the home page and lands on its organizer page. */
export async function startExchange(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await page.getByLabel("What's the occasion?").fill(name);
  await page.getByLabel("Budget").fill("$25");
  await page.getByRole("button", { name: "Start an exchange" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  // The organizer link: the page tidies "?new=1" out of the address bar once it has loaded.
  await expect(page).toHaveURL(/\/admin\/[\w-]+$/);
  return page.url();
}

/** Adds people through "Paste a list". */
export async function pasteList(page: Page, lines: readonly string[]): Promise<void> {
  await page.getByRole("button", { name: "Paste a list" }).click();
  const dialog = page.getByRole("dialog", { name: "Paste a list" });
  await dialog.getByLabel("List of people").fill(lines.join("\n"));
  await dialog.getByRole("button", { name: /^Add \d+ (person|people)$/ }).click();
  await expect(dialog).toBeHidden();
}

export async function drawNames(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Draw names" }).click();
  await page
    .getByRole("dialog", { name: /^Draw names for/ })
    .getByRole("button", { name: "Draw names" })
    .click();
  await expect(page.getByRole("heading", { name: "Names are drawn" })).toBeVisible();
}

/** The list row for one person on the organizer page. */
export function personRow(page: Page, name: string): Locator {
  // Scoped to the roster itself: a dialog's preview list can briefly show the same names.
  return page
    .getByRole("list", { name: "People in this exchange" })
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

/** Opens a person's "send link" dialog and returns their private link, read from the dialog. */
export async function linkFor(page: Page, name: string): Promise<string> {
  await personRow(page, name)
    .getByRole("button", { name: /^Send (link|again)$/ })
    .click();
  const dialog = page.getByRole("dialog", { name: /^Send .* their link$/ });
  const option = dialog.getByRole("button", { name: /Copy the link on its own/ });
  const detail = (await option.textContent()) ?? "";
  const path = /\/reveal\/[\w-]+/.exec(detail)?.[0];
  if (!path) throw new Error(`No link found for ${name}`);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  return path;
}

/** Unfolds the slip on a participant's page and returns the name written on it. */
export async function unfoldSlip(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Unfold your slip" }).click();
  const announcement = page.getByRole("status").filter({ hasText: /^You drew / });
  await expect(announcement).toHaveText(/^You drew .+\.$/);
  return ((await announcement.textContent()) ?? "").replace(/^You drew /, "").replace(/\.$/, "");
}
