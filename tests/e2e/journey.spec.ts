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

/**
 * The whole life of an exchange, as an organizer and a participant would live it. One long test
 * on purpose: each step depends on the state the previous one left behind, which is the point.
 */
test("an exchange from first visit to opened slips", async ({ page, browser }) => {
  const name = `Journey ${test.info().project.name} ${Date.now()}`;

  await test.step("the home page refuses an exchange with no name", async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "Start an exchange" }).click();
    await expect(page.getByText("A name is required.")).toBeVisible();
  });

  const organizerUrl = await startExchange(page, name);

  await test.step("the organizer is told to save the link", async () => {
    await expect(page.getByRole("heading", { name: "First, save this page's link" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "The table is empty" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Draw names" })).toBeDisabled();
  });

  await test.step("people are added one at a time, with mistakes caught", async () => {
    await page.getByLabel("Name", { exact: true }).fill("Ada Lovelace");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("That email address doesn't look right.")).toBeVisible();
    // The form keeps what was typed, so only the mistake needs fixing.
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Ada Lovelace");

    await page.getByLabel("Email").fill("ada@example.com");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(personRow(page, "Ada Lovelace")).toContainText("ada@example.com");

    await page.getByLabel("Name", { exact: true }).fill("ada lovelace");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("ada lovelace is already on the list.")).toBeVisible();
  });

  await test.step("a pasted list is previewed, then imported", async () => {
    await page.getByRole("button", { name: "Paste a list" }).click();
    const dialog = page.getByRole("dialog", { name: "Paste a list" });
    await dialog
      .getByLabel("List of people")
      .fill("Ben, ben@example.com, 412-555-0101\nCy <cy@example.com>\nDee\nAda Lovelace\nbroken@");
    await expect(dialog.getByText("4 people found")).toBeVisible();
    await expect(dialog.getByText("Line 5: No name on this line")).toBeVisible();
    await dialog.getByRole("button", { name: "Add 4 people" }).click();

    await expect(
      page.getByText("3 people added. Ada Lovelace was already on the list."),
    ).toBeVisible();
    await expect(personRow(page, "Ben")).toContainText("412-555-0101");
    await expect(page.getByRole("heading", { name: "4 names on the table" })).toBeVisible();
  });

  await test.step("a typo is fixed and an extra person removed", async () => {
    await pasteList(page, ["Extra Person"]);
    await page.getByRole("button", { name: "Remove Extra Person" }).click();
    await expect(personRow(page, "Extra Person")).toHaveCount(0);

    await page.getByRole("button", { name: "Edit Dee" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Dee" });
    await dialog.getByLabel("Name").fill("Dee Dee");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(personRow(page, "Dee Dee")).toBeVisible();
  });

  await test.step("two people are kept apart", async () => {
    await page.getByLabel("First person").selectOption({ label: "Ada Lovelace" });
    await page.getByLabel("Second person").selectOption({ label: "Ben" });
    await page.getByRole("button", { name: "Keep apart" }).click();
    await expect(page.getByText("Ada Lovelace and Ben", { exact: true })).toBeVisible();
  });

  await test.step("names are drawn and the list locks", async () => {
    await drawNames(page);
    await expect(page.getByRole("heading", { name: "Everyone's links" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Paste a list" })).toHaveCount(0);
    await expect(personRow(page, "Ada Lovelace")).toContainText("Not sent yet");
  });

  const adaLink = await linkFor(page, "Ada Lovelace");

  await test.step("copying a link marks that person as sent", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await personRow(page, "Ada Lovelace").getByRole("button", { name: "Send link" }).click();
    await page.getByRole("button", { name: /Copy the link on its own/ }).click();
    await expect(page.getByText("Link copied")).toBeVisible();
    await expect(personRow(page, "Ada Lovelace")).toContainText(/Sent [A-Z][a-z]{2} \d+/);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(adaLink);
  });

  await test.step('"sent" can be taken back when the message did not go', async () => {
    await personRow(page, "Ada Lovelace").getByRole("button", { name: "Send again" }).click();
    const dialog = page.getByRole("dialog", { name: "Send Ada their link" });
    await expect(dialog).toContainText(/Marked as sent [A-Z][a-z]{2} \d+/);

    await dialog.getByRole("button", { name: /mark as not sent/ }).click();
    await expect(personRow(page, "Ada Lovelace")).toContainText("Not sent yet");
    await expect(dialog).not.toContainText("Marked as sent");

    // Send it properly this time.
    await dialog.getByRole("button", { name: /Copy a message with the link/ }).click();
    await expect(page.getByText("Message copied")).toBeVisible();
    await expect(personRow(page, "Ada Lovelace")).toContainText(/Sent [A-Z][a-z]{2} \d+/);
  });

  let drawn = "";
  await test.step("Ada unfolds her slip in her own browser", async () => {
    const adasBrowser = await browser.newContext();
    const adasPage = await adasBrowser.newPage();
    await adasPage.goto(adaLink);

    await expect(adasPage.getByRole("heading", { level: 1 })).toHaveText(
      "Ada, you've drawn a name.",
    );
    // The match is not on the page until she asks for it.
    for (const other of ["Ben", "Cy", "Dee Dee"]) {
      await expect(adasPage.getByText(other, { exact: true })).toHaveCount(0);
    }

    drawn = await unfoldSlip(adasPage);
    expect(["Cy", "Dee Dee"]).toContain(drawn); // never herself, never Ben
    await expect(
      adasPage.getByRole("heading", { name: `${drawn.split(" ")[0]}’s wishlist` }),
    ).toBeVisible();

    await adasPage.getByLabel("Your wishlist").fill("Mechanical pencils\nAnything by Babbage");
    await adasPage.getByRole("button", { name: "Save wishlist" }).click();
    await expect(adasPage.getByText("Wishlist saved")).toBeVisible();
    // Saving must not wipe what was typed, and must not fold the slip back up.
    await expect(adasPage.getByLabel("Your wishlist")).toHaveValue(
      "Mechanical pencils\nAnything by Babbage",
    );
    await expect(adasPage.getByRole("button", { name: "Fold it back up" })).toBeVisible();

    await adasPage.getByRole("button", { name: "Fold it back up" }).click();
    await adasPage.reload();
    await expect(adasPage.getByRole("heading", { level: 1 })).toHaveText("Welcome back, Ada.");
    await expect(adasPage.getByLabel("Your wishlist")).toHaveValue(
      "Mechanical pencils\nAnything by Babbage",
    );
    expect(await unfoldSlip(adasPage)).toBe(drawn);
    await adasBrowser.close();
  });

  await test.step("the organizer sees that she opened it, and nothing more", async () => {
    await page.reload();
    await expect(personRow(page, "Ada Lovelace")).toContainText(/Opened [A-Z][a-z]{2} \d+/);
    await expect(personRow(page, "Ada Lovelace")).toContainText("Wishlist");
    await expect(page.getByText("Mechanical pencils")).toHaveCount(0);
  });

  await test.step("a redraw keeps the slip Ada has seen", async () => {
    await page.getByRole("button", { name: "Redraw" }).click();
    const dialog = page.getByRole("dialog", { name: "Redraw names?" });
    await expect(dialog).toContainText("Ada has already opened a slip and keeps the name they saw");
    await dialog.getByRole("button", { name: "Redraw" }).click();
    await expect(page.getByText("Names redrawn for 3. 1 kept the name they'd seen.")).toBeVisible();

    const adasBrowser = await browser.newContext();
    const adasPage = await adasBrowser.newPage();
    await adasPage.goto(adaLink);
    expect(await unfoldSlip(adasPage)).toBe(drawn);
    await adasBrowser.close();
  });

  await test.step("resetting reopens the list", async () => {
    await page.getByRole("button", { name: "Reset the draw" }).click();
    const dialog = page.getByRole("dialog", { name: "Reset the draw?" });
    await expect(dialog).toContainText("already opened by Ada");
    await dialog.getByRole("button", { name: "Reset the draw" }).click();
    await expect(page.getByRole("heading", { name: "4 names on the table" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Paste a list" })).toBeVisible();
  });

  await test.step("the exchange is remembered on this device, until deleted", async () => {
    await page.goto("/");
    await expect(page.getByRole("link", { name })).toHaveAttribute(
      "href",
      new URL(organizerUrl).pathname,
    );

    await page.goto(organizerUrl);
    await page.getByRole("button", { name: "Delete exchange" }).click();
    const dialog = page.getByRole("dialog", { name: `Delete ${name}?` });
    await expect(dialog.getByRole("button", { name: "Delete forever" })).toBeDisabled();
    await dialog.getByLabel('Type "delete" to confirm').fill("delete");
    await dialog.getByRole("button", { name: "Delete forever" }).click();

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("link", { name })).toHaveCount(0);
    const gone = await page.goto(organizerUrl);
    expect(gone?.status()).toBe(404);
    expect((await page.goto(adaLink))?.status()).toBe(404);
  });
});
