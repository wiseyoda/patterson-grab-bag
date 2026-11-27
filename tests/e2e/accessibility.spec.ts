import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { drawNames, expect, linkFor, pasteList, startExchange, test, unfoldSlip } from "./support";

/**
 * Automated accessibility checks (axe-core, WCAG 2.2 A and AA) on every screen and state, in
 * both color schemes. Automated checks catch roughly the mechanical third of issues: contrast,
 * names, roles, structure. They are a floor, not a certificate.
 */
async function expectNoViolations(page: Page, state: string): Promise<void> {
  // Measure the settled screen: a dialog or toast that is still fading in has, for that
  // instant, less contrast than it will a moment later.
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(finite.map((animation) => animation.finished));
  });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help}\n${violation.nodes.map((node) => `    ${node.target.join(" ")}`).join("\n")}`,
  );
  expect(summary, `accessibility violations on ${state}`).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme} mode`, () => {
    test.use({ colorScheme });

    test("the home page and the 404 page", async ({ page }) => {
      await page.goto("/");
      await expectNoViolations(page, "home");

      await page.getByRole("button", { name: "Start an exchange" }).click();
      await expect(page.getByText("A name is required.")).toBeVisible();
      await expectNoViolations(page, "home with a validation error");

      await page.goto("/nowhere");
      await expectNoViolations(page, "not found");
    });

    test("the organizer page, before and after the draw", async ({ page }) => {
      await startExchange(page, `A11y ${colorScheme} ${Date.now()}`);
      await expectNoViolations(page, "organizer, empty");

      await pasteList(page, ["Ada, ada@example.com", "Ben, 412-555-0101", "Cy", "Dee"]);
      await page.getByLabel("First person").selectOption({ label: "Ada" });
      await page.getByLabel("Second person").selectOption({ label: "Ben" });
      await page.getByRole("button", { name: "Keep apart" }).click();
      await expect(page.getByText("Ada and Ben", { exact: true })).toBeVisible();
      await expectNoViolations(page, "organizer, ready to draw");

      await page.getByRole("button", { name: "Paste a list" }).click();
      await page.getByLabel("List of people").fill("Eve\nnot-an-email@");
      await expectNoViolations(page, "organizer, paste dialog");
      await page.getByRole("button", { name: "Close" }).click();

      await drawNames(page);
      await expectNoViolations(page, "organizer, drawn");

      await page.getByRole("button", { name: "Send link" }).first().click();
      await expect(page.getByRole("dialog", { name: /^Send .* their link$/ })).toBeVisible();
      await expectNoViolations(page, "organizer, send dialog");
    });

    test("the participant page, folded and unfolded", async ({ page }) => {
      await startExchange(page, `A11y slip ${colorScheme} ${Date.now()}`);
      await pasteList(page, ["Ada", "Ben", "Cy"]);
      await drawNames(page);
      await page.goto(await linkFor(page, "Ada"));
      await expectNoViolations(page, "slip, folded");

      await unfoldSlip(page);
      // The unfolding is spring-driven from script, which `getAnimations` cannot see.
      await page.waitForTimeout(1_800);
      await expectNoViolations(page, "slip, unfolded");
    });
  });
}

test("the whole first-run flow works from the keyboard alone", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab"); // the wordmark
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("What's the occasion?")).toBeFocused();
  await page.keyboard.type("Keyboard only");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Keyboard only" })).toBeVisible();

  // A modal dialog makes the rest of the page inert: Tab may pass through the browser's own
  // toolbar (the page then has no focused element), but it can never reach the page behind.
  const edit = page.getByRole("button", { name: "Edit" });
  await edit.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Exchange details" });
  await expect(dialog).toBeVisible();
  for (let presses = 0; presses < 12; presses++) {
    await page.keyboard.press("Tab");
    const focusIsBehindDialog = await dialog.evaluate(
      (element) =>
        document.activeElement !== document.body && !element.contains(document.activeElement),
    );
    expect(focusIsBehindDialog).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
});
