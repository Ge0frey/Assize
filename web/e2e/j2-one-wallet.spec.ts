import { expect, test } from "@playwright/test";
import { shot } from "./scripts";
import { LOCAL, newAccount, profile } from "./wallet";

/** One visitor, one new wallet that has never seen this network: from nothing to a refund. */
test("J2: a new wallet joins a practice agreement and is refunded", async ({ browser }) => {
  test.setTimeout(LOCAL ? 240_000 : 600_000);
  const { page, wallet } = await profile(browser, await newAccount(), { chainId: 1, network: "missing" });

  await test.step("gets ready", async () => {
    await page.goto("/");
    await page.getByRole("link", { name: "Try it with your wallet" }).first().click();
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await page.getByRole("button", { name: "Switch network" }).click();
    await page.getByRole("button", { name: "Get 100,000 test dollars" }).click();
    await expect(page.getByRole("heading", { name: "Let Assize collect payments" })).toBeVisible();
    await page.screenshot(shot("j2-1-ready"));
    await page.getByRole("button", { name: "Let Assize collect payments" }).click();
    await expect(page.getByRole("heading", { name: "You’re ready" })).toBeVisible();
    await page.getByRole("link", { name: "Continue to a practice agreement" }).click();
  });

  await test.step("joins at the shared price", async () => {
    await page.waitForURL(/\/agreement\?id=\d+/);
    await expect(page.getByText("Anyone who joins can open the shared price.")).toBeVisible();
    await page.screenshot(shot("j2-2-join"));
    await page.getByRole("button", { name: "Join this agreement" }).click();
    await page.waitForURL(/\/buy\?id=\d+/);
  });

  await test.step("orders ten and pays $2,000", async () => {
    await page.getByRole("button", { name: "Unlock with one signature" }).click();
    await page.getByLabel(/from 1 to 99/).fill("10");
    await page.getByRole("button", { name: "Order and pay $2,000" }).click();
    await expect(page.getByRole("heading", { name: "Order paid" })).toBeVisible();
  });

  await test.step("closes the period and is refunded", async () => {
    await page.getByRole("link", { name: "Open the public page" }).click();
    const close = page.getByRole("button", { name: "Close this period" });
    await expect(close).toBeEnabled({ timeout: 70_000 });
    await expect(page.getByText("With this few customers, a refund could hint at whose price was lowest.")).toBeVisible();
    await close.click();
    await expect(page.locator(".answer-big")).toHaveText("Yes", { timeout: 60_000 });
    await page.getByRole("link", { name: "You buy here. Open your own page" }).click();
    await expect(page.locator(".got")).toHaveText("$300");
    await expect(page.locator("main")).toContainText("$30 for each of 10 units.");
    await page.screenshot(shot("j2-3-refund"));
  });

  expect(wallet.requests.filter((r) => r === "eth_sendTransaction")).toHaveLength(5);
  expect(wallet.requests.filter((r) => r === "eth_signTypedData_v4")).toHaveLength(1);
});
