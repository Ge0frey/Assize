import { expect, test } from "@playwright/test";
import { shot } from "./scripts";
import { LOCAL, newAccount, profile } from "./wallet";

test("J3: a supplier opens two agreements and invites a customer", async ({ browser }) => {
  test.setTimeout(LOCAL ? 180_000 : 600_000);
  const supplier = await profile(browser, await newAccount());
  const customer = await profile(browser, await newAccount());
  const { page } = supplier;
  const name = `Field radio ${supplier.wallet.address.slice(2, 8)}`;

  await test.step("fills in the terms first, and keeps them while getting ready", async () => {
    await page.goto("/open");
    await page.getByRole("button", { name: "Get ready, then open it" }).click();
    await expect(page.getByText("Name the product, so customers can find it.")).toBeVisible();
    await page.getByLabel("Product").fill(name);
    await page.getByLabel("Sold by the").fill("radio");
    await page.getByLabel("Largest order").fill("250");
    await page.getByRole("button", { name: "Get ready, then open it" }).click();
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await page.getByRole("link", { name: "Go back to where you were" }).click();
    await expect(page.getByLabel("Product")).toHaveValue(name);
    await page.screenshot(shot("j3-1-open"));
    await page.getByRole("button", { name: "Open the agreement" }).click();
    await page.waitForURL(/\/supply\?id=\d+/);
  });
  const id = new URL(page.url()).searchParams.get("id");

  await test.step("invites a customer, after two mistakes", async () => {
    await expect(page.getByRole("heading", { name: "Invite your first customer" })).toBeVisible();
    await page.getByLabel("Price, in test dollars").fill("352.50");
    await page.getByLabel("Wallet address").fill("0x1234");
    await page.getByRole("button", { name: "Invite customer" }).click();
    await expect(page.getByText("That isn’t a wallet address.")).toBeVisible();
    await page.getByLabel("Wallet address").fill(supplier.wallet.address);
    await page.getByRole("button", { name: "Invite customer" }).click();
    await expect(page.getByText("That’s your own wallet.")).toBeVisible();
    await page.getByLabel("Wallet address").fill(customer.wallet.address);
    await page.getByLabel("Name, kept in this browser").fill("Harbor Office");
    await page.getByRole("button", { name: "Invite customer" }).click();
    await expect(page.getByRole("heading", { name: "Harbor Office can now order" })).toBeVisible();
  });

  await test.step("the customer opens the same price", async () => {
    await customer.page.goto(`/ready?need=pay&next=${encodeURIComponent(`/buy?id=${id}`)}`);
    await customer.page.getByRole("button", { name: "Connect wallet" }).click();
    await customer.page.goto(`/buy?id=${id}`);
    await customer.page.getByRole("button", { name: "Unlock with one signature" }).click();
    await expect(customer.page.locator(".record")).toContainText("$352.50");
  });

  await test.step("opens a second one, and finds both", async () => {
    await page.goto("/open");
    await page.getByLabel("Product").fill(`${name} case`);
    await page.getByText("Open to join").click();
    await page.getByLabel("Shared price, in test dollars").fill("12");
    await page.getByRole("button", { name: "Open the agreement" }).click();
    await page.waitForURL(/\/supply\?id=\d+/);
    await page.goto("/agreements");
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: `${name} case` })).toBeVisible();
    await page.screenshot(shot("j3-2-my-agreements"));
  });

  await test.step("the register lists the terms", async () => {
    await page.goto("/#register");
    const row = page.locator(".reg tr").filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(row).toContainText("1 to 250 radios");
    await expect(row).not.toContainText("$");
    await row.getByRole("link").click();
    await expect(page.locator(".terms")).toContainText("20%");
    await expect(page.locator(".terms")).toContainText("30 days");
  });
});
