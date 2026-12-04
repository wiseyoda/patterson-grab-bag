import {
  drawNames,
  expect,
  linkFor,
  pasteList,
  personRow,
  startExchange,
  test,
  unfoldSlip,
} from "./support";

test.describe("what leaves the server", () => {
  test("a participant's page contains no match until they unfold the slip", async ({
    page,
    request,
  }) => {
    const organizerUrl = await startExchange(page, `Privacy ${Date.now()}`);
    await pasteList(page, ["Ada", "Ben", "Cy"]);
    await drawNames(page);
    const adaLink = await linkFor(page, "Ada");

    // What a link preview or a mail scanner sees: the raw page, several times, no JavaScript.
    for (let fetches = 0; fetches < 3; fetches++) {
      const response = await request.get(adaLink);
      const html = await response.text();
      expect(response.ok()).toBe(true);
      expect(html).toContain("Ada");
      expect(html).not.toMatch(/\b(Ben|Cy)\b/);
    }

    // And being fetched does not count as being opened.
    await page.goto(organizerUrl);
    await expect(personRow(page, "Ada")).toContainText("Not sent yet");
  });

  test("a slip folded back up has no name left in the page", async ({ page }) => {
    await startExchange(page, `Folded ${Date.now()}`);
    await pasteList(page, ["Ada", "Ben", "Cy"]);
    await drawNames(page);
    await page.goto(await linkFor(page, "Ada"));

    const drawn = await unfoldSlip(page);
    await expect(page.locator("body")).toContainText(drawn);

    await page.getByRole("button", { name: "Fold it back up" }).click();

    // Not hidden: gone. Nothing for a screen reader, a search or "select all" to find.
    await expect(page.locator("body")).not.toContainText(drawn);
    expect(await page.content()).not.toContain(drawn);

    // And it comes back from the server, not from memory.
    const asked = page.waitForRequest((request) => request.method() === "POST");
    expect(await unfoldSlip(page)).toBe(drawn);
    await asked;
  });

  test("the organizer page never receives who drew whom", async ({ page }) => {
    const payloads: string[] = [];
    page.on("response", (response) => {
      if (response.url().includes("/admin/")) {
        void response.text().then(
          (body) => payloads.push(body),
          () => undefined,
        );
      }
    });

    await startExchange(page, `Blind ${Date.now()}`);
    await pasteList(page, ["Ada", "Ben", "Cy"]);
    await drawNames(page);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Names are drawn" })).toBeVisible();

    expect(payloads.length).toBeGreaterThan(0);
    for (const payload of payloads) expect(payload).not.toMatch(/recipient/i);
  });

  test("a link preview names the participant and the exchange, nothing else", async ({ page }) => {
    const exchange = `Preview ${Date.now()}`;
    await startExchange(page, exchange);
    await pasteList(page, ["Ada Lovelace", "Ben", "Cy"]);
    await drawNames(page);
    await page.goto(await linkFor(page, "Ada Lovelace"));

    await expect(page).toHaveTitle(`Ada's slip for ${exchange} | Grab Bag`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

test.describe("links that match nothing", () => {
  for (const path of [
    "/admin/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "/reveal/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "/admin/short",
    "/reveal/%27%20OR%201%3D1--",
    "/nowhere",
  ]) {
    test(`${path} is a plain 404`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(
        page.getByRole("heading", { name: "This link doesn’t lead anywhere" }),
      ).toBeVisible();
    });
  }
});

test.describe("before the draw", () => {
  test("a participant can leave a wishlist while they wait", async ({ page, browser }) => {
    await startExchange(page, `Waiting ${Date.now()}`);
    await pasteList(page, ["Ada", "Ben", "Cy"]);
    // Links exist before the draw; the organizer page builds them the same way afterwards.
    await drawNames(page);
    const adaLink = await linkFor(page, "Ada");
    await page.getByRole("button", { name: "Reset the draw" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reset the draw" }).click();
    await expect(page.getByRole("heading", { name: "3 names on the table" })).toBeVisible();

    const context = await browser.newContext();
    const adasPage = await context.newPage();
    await adasPage.goto(adaLink);
    await expect(adasPage.getByRole("heading", { level: 1 })).toHaveText(
      "Nothing to unfold yet, Ada.",
    );
    await expect(adasPage.getByRole("button", { name: "Unfold your slip" })).toHaveCount(0);

    await adasPage.getByLabel("Your wishlist").fill("Tea");
    await adasPage.getByRole("button", { name: "Save wishlist" }).click();
    await expect(adasPage.getByText("Wishlist saved")).toBeVisible();
    await context.close();

    await page.reload();
    await expect(personRow(page, "Ada")).toContainText("Wishlist");
  });
});
