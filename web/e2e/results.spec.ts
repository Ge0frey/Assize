import { expect, test } from "@playwright/test";
import { chainTools, market, shot } from "./scripts";
import { connect, newAccount, profile } from "./wallet";

test("F6: a price cut deeper than the held share reads as still owed", async ({ browser }) => {
  test.setTimeout(180_000);
  const { id, customers } = await market([
    { cents: 10_000, units: 10 },
    { cents: 5_000, units: 10, promised: false },
  ]);
  const { page } = await profile(browser, customers[0]!);
  await connect(page);
  await page.goto(`/agreement?id=${id}`);
  const close = page.getByRole("button", { name: "Close this period" });
  await expect(close).toBeEnabled({ timeout: 70_000 });
  await close.click();
  await expect(page.locator(".answer-big")).toHaveText("No", { timeout: 60_000 });
  await page.screenshot(shot("f6-1-public-no"));
  await page.goto(`/buy?id=${id}`);
  await page.getByRole("button", { name: "Unlock with one signature" }).click();
  await expect(page.getByRole("heading", { name: "Your supplier sold for less. You are still owed." })).toBeVisible();
  await expect(page.locator(".got")).toHaveText("$200");
  await expect(page.locator("main")).toContainText("Refunded, but not in full.");
  await expect(page.locator("main")).not.toContainText("Refunded in full.");
  await page.screenshot(shot("f6-2-still-owed"));
});

test("F4: an order without enough test dollars moves no money", async ({ browser }) => {
  test.setTimeout(120_000);
  const { id, customers } = await market([{ cents: 500_000 }]);
  const { page } = await profile(browser, customers[0]!);
  await connect(page);
  await page.goto(`/buy?id=${id}`);
  await page.getByRole("button", { name: "Unlock with one signature" }).click();
  await page.getByLabel(/from 1 to 99/).fill("100");
  await expect(page.getByText("This agreement covers 1 to 99 crates.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Order and pay" })).toBeDisabled();
  await page.getByLabel(/from 1 to 99/).fill("50");
  await page.getByRole("button", { name: "Order and pay $250,000" }).click();
  await expect(page.getByRole("heading", { name: "Not paid: not enough test dollars" })).toBeVisible();
  await page.screenshot(shot("f4-not-paid"));
  await page.getByRole("button", { name: "Change the order" }).click();
  await page.getByLabel(/from 1 to 99/).fill("3");
  await page.getByRole("button", { name: "Order and pay $15,000" }).click();
  await expect(page.getByRole("heading", { name: "Order paid" })).toBeVisible();
  await expect(page.locator(".record")).toContainText("3 crates");
});

test("F5: six customers are refunded over two transactions", async ({ browser }) => {
  test.setTimeout(180_000);
  const { id, customers } = await market([
    ...Array.from({ length: 5 }, () => ({ cents: 2_000, units: 10 })),
    { cents: 1_800, units: 1 },
  ]);
  const { page } = await profile(browser, customers[0]!);
  // This visitor's clock runs six seconds fast, so the button turns on before the contract agrees.
  await page.addInitScript(() => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + 6_000;
  });
  await connect(page);
  await page.goto(`/agreement?id=${id}`);
  const close = page.getByRole("button", { name: "Close this period" });
  await expect(close).toBeEnabled({ timeout: 70_000 });
  await close.click();
  await expect(page.getByRole("heading", { name: "Some refunds are still queued" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("5 of 6 customers are settled.")).toBeVisible();
  await page.screenshot(shot("f5-queued"));
  await page.getByRole("button", { name: "Continue refunds" }).click();
  await expect(page.locator(".answer-big")).toHaveText("Yes", { timeout: 60_000 });
});

test("two people close at once: the second one hears about it", async ({ browser }) => {
  test.setTimeout(180_000);
  const { id, customers } = await market([
    { cents: 2_000, units: 10 },
    { cents: 1_900, units: 10 },
  ]);
  const { closePeriod } = await chainTools();
  const { page, wallet } = await profile(browser, await newAccount());
  await connect(page);
  await page.goto(`/agreement?id=${id}`);
  const close = page.getByRole("button", { name: "Close this period" });
  await expect(close).toBeEnabled({ timeout: 70_000 });
  // Hold this page's reads while someone else closes, so its button is still there to press.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/127\.0\.0\.1:8545/, async (route) => {
    await held;
    await route.continue();
  });
  await closePeriod(customers[0]!, BigInt(id), 1);
  await close.click();
  release();
  await expect(page.getByText("Already closed.")).toBeVisible();
  await expect(page.locator(".answer-big")).toHaveText("Yes", { timeout: 60_000 });
  expect(wallet.requests).toEqual([]);
});
