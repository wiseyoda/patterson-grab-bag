import { databaseUrl, withClient } from "../integration/database";

import { drawNames, expect, pasteList, personRow, startExchange, test } from "./support";

/**
 * The two ends of connecting Gmail that happen in the browser: leaving for Google's consent
 * screen, and coming back from it. Google itself is never contacted. The middle (exchanging the
 * code, storing the token, sending mail) is covered by `tests/integration/gmail.test.ts`.
 */
test.describe("connecting Gmail", () => {
  test("sends the organizer to Google with a flow cookie, and handles them cancelling", async ({
    page,
  }) => {
    let consentUrl: URL | undefined;
    await page.route("https://accounts.google.com/**", async (route) => {
      consentUrl = new URL(route.request().url());
      await route.fulfill({ contentType: "text/html", body: "<title>Consent</title>" });
    });

    const organizerUrl = await startExchange(page, `Gmail ${Date.now()}`);
    await expect(page.getByRole("heading", { name: "Send from your Gmail" })).toBeVisible();

    await page.getByRole("button", { name: "Connect Gmail" }).click();
    await expect(page).toHaveTitle("Consent");

    expect(consentUrl?.pathname).toBe("/o/oauth2/v2/auth");
    const query = Object.fromEntries(consentUrl?.searchParams ?? []);
    expect(query).toMatchObject({
      client_id: "e2e-client-id.apps.googleusercontent.com",
      redirect_uri: "http://127.0.0.1:3311/api/auth/gmail/callback",
      response_type: "code",
      scope: "openid email https://www.googleapis.com/auth/gmail.send",
      code_challenge_method: "S256",
    });

    // The flow state travels in a cookie the page's own scripts cannot read.
    const cookie = (await page.context().cookies()).find((item) => item.name === "gb_oauth");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    expect(cookie?.value).not.toContain(new URL(organizerUrl).pathname.split("/").pop());

    // Google sends them back having pressed "Cancel".
    await page.goto(`/api/auth/gmail/callback?error=access_denied&state=${query.state}`);
    await expect(page).toHaveURL(organizerUrl);
    await expect(
      page.getByText("Gmail wasn't connected: the request was cancelled."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect Gmail" })).toBeVisible();
    // The cookie is single use.
    expect((await page.context().cookies()).some((item) => item.name === "gb_oauth")).toBe(false);
  });

  test("rejects a callback that does not belong to a flow this browser started", async ({
    page,
  }) => {
    await page.goto("/api/auth/gmail/callback?code=stolen-code&state=made-up-state");

    await expect(page).toHaveURL("/");
    await expect(
      page.getByText("That took too long, so Gmail wasn't connected. Try again."),
    ).toBeVisible();
  });

  test("an error raised inside a dialog is shown in that dialog, and can be dismissed", async ({
    page,
  }) => {
    const name = `Lapsed ${Date.now()}`;
    await startExchange(page, name);
    await pasteList(page, ["Ada, ada@example.com", "Ben", "Cy"]);
    await drawNames(page);
    // A connection whose stored token can no longer be opened, as after a key rotation.
    await withClient(databaseUrl("grab_bag_e2e"), (client) =>
      client.query(
        `INSERT INTO "GmailCredential" ("id", "eventId", "gmailAddress", "refreshTokenCiphertext")
         SELECT gen_random_uuid(), "id", 'organizer@gmail.com', 'v2.not.a.token'
         FROM "Event" WHERE "name" = $1`,
        [name],
      ),
    );
    await page.reload();

    await personRow(page, "Ada").getByRole("button", { name: "Send link" }).click();
    const dialog = page.getByRole("dialog", { name: "Send Ada their link" });
    await dialog.getByRole("button", { name: /Email it from your Gmail/ }).click();

    // Inside the dialog: outside it, the message would be inert and under the backdrop.
    const message = dialog.getByText("Gmail is no longer connected for this exchange.");
    await expect(message).toBeVisible();
    // It does not sit on top of the dialog's own controls.
    const [messageBox, titleBox] = await Promise.all([
      message.boundingBox(),
      dialog.getByRole("heading", { name: "Send Ada their link" }).boundingBox(),
    ]);
    expect((messageBox?.y ?? 0) + (messageBox?.height ?? 0)).toBeLessThanOrEqual(titleBox?.y ?? 0);
    // The dialog has moved on to what still works.
    await expect(dialog.getByRole("link", { name: /Email it from your mail app/ })).toBeVisible();

    await dialog.getByRole("button", { name: "Dismiss" }).click();
    await expect(message).toBeHidden();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("button", { name: "Reconnect Gmail" })).toBeVisible();
  });

  test("offers the device's mail app when Gmail is not connected", async ({ page }) => {
    await startExchange(page, `Mail app ${Date.now()}`);
    await pasteList(page, ["Ada, ada@example.com", "Ben", "Cy"]);
    await drawNames(page);

    await expect(page.getByRole("button", { name: "Email everyone" })).toHaveCount(0);
    await page.getByRole("button", { name: "Send link" }).first().click();
    const option = page.getByRole("link", { name: /Email it from your mail app/ });
    await expect(option).toHaveAttribute("href", /^mailto:ada%40example\.com\?subject=/);
  });
});
