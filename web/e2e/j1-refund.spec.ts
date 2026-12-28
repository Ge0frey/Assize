import { expect, test } from "@playwright/test";
import { cast, openStory, shot } from "./scripts";
import { connect, LOCAL, PHONE, profile, sendTestBnb } from "./wallet";

/** The golden path: a secret lower price pays four agencies back. */
test("J1: a secret lower price refunds the agencies, and nobody else sees a price", async ({ browser }) => {
  test.setTimeout(LOCAL ? 240_000 : 600_000);
  const { corrin, marlow, quill } = await cast();
  const id = await openStory();
  if (!LOCAL) await sendTestBnb(quill!.wallet.address); // it closes the period, which needs more than the story gives it

  const agency = await profile(browser, marlow!.wallet);
  const supplier = await profile(browser, corrin!.wallet);
  const freight = await profile(browser, quill!.wallet);
  const phone = await (await browser.newContext(PHONE)).newPage();
  await Promise.all([connect(agency.page), connect(supplier.page), connect(freight.page)]);

  await test.step("City of Marlow has paid, and waits on its own page", async () => {
    await agency.page.goto(`/buy?id=${id}`);
    await expect(agency.page.getByRole("heading", { name: "Your price is locked" })).toBeVisible();
    await expect(agency.page.locator("main")).not.toContainText("$");
    await agency.page.screenshot(shot("j1-1-marlow-locked"));
    await agency.page.getByRole("button", { name: "Unlock with one signature" }).click();
    await expect(agency.page.getByRole("heading", { name: "Order paid" })).toBeVisible();
    await expect(agency.page.locator(".record")).toContainText("$410");
    await expect(agency.page.locator(".record")).toContainText("$3,280");
  });

  await test.step("Corrin Devices invites Quill Freight at a sealed $352", async () => {
    const { page } = supplier;
    await page.goto(`/supply?id=${id}`);
    await page.getByRole("button", { name: "Unlock with one signature" }).click();
    await expect(page.locator(".cust")).toContainText("$410");
    await expect(page.locator(".cust")).toContainText("$388");
    await expect(page.getByText("$10,806 is held in the contract this period. $43,224 has already reached you.")).toBeVisible();
    await page.getByLabel("Wallet address").fill(quill!.wallet.address);
    await page.getByLabel("Price, in test dollars").fill("352");
    await page.getByText("Promise this customer the lowest price").click();
    await page.screenshot(shot("j1-2-supply"));
    await page.getByRole("button", { name: "Invite customer" }).click();
    await expect(page.getByRole("heading", { name: "Quill Freight can now order" })).toBeVisible();
    await page.screenshot(shot("j1-3-invited"));
  });

  await test.step("Quill Freight sees $352 and pays $17,600 for 50", async () => {
    const { page } = freight;
    await page.goto(`/buy?id=${id}`);
    await page.getByRole("button", { name: "Unlock with one signature" }).click();
    await page.getByLabel(/from 1 to 99/).fill("50");
    await page.screenshot(shot("j1-4-order"));
    await page.getByRole("button", { name: "Order and pay $17,600" }).click();
    await expect(page.getByRole("heading", { name: "Order paid" })).toBeVisible();
    await expect(page.locator(".record")).toContainText("$3,520");
    await page.screenshot(shot("j1-5-paid"));
    expect(freight.wallet.requests).toEqual(["eth_signTypedData_v4", "eth_sendTransaction"]);
  });

  await test.step("a phone without a wallet sees five locks and no price", async () => {
    await phone.goto(`/agreement?id=${id}`);
    await expect(phone.locator(".fig .blk.is-sealed")).toHaveCount(5);
    await expect(phone.getByText("Price and order locked")).toHaveCount(5);
    await expect(phone.locator("main")).not.toContainText("$");
    await phone.screenshot(shot("j1-6-public-phone"));
  });

  await test.step("anyone closes the period, and Marlow’s open page changes by itself", async () => {
    const { page } = freight;
    await page.goto(`/agreement?id=${id}`);
    const close = page.getByRole("button", { name: "Close this period" });
    await expect(close).toBeEnabled({ timeout: 70_000 });
    await page.screenshot(shot("j1-7-ready-to-close"));
    await close.click();
    await expect(page.getByText("All refunds paid in full:")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".answer-big")).toHaveText("Yes");
    await expect(page.locator("main")).not.toContainText("$");
    await page.screenshot(shot("j1-8-closed"));

    await expect(agency.page.locator(".got")).toHaveText("$2,320");
    await expect(agency.page.locator("main")).toContainText("Refunded in full.");
    await expect(agency.page.locator("main")).toContainText("the lowest price anyone paid was $352");
    await agency.page.screenshot(shot("j1-9-refund"));
    expect(agency.wallet.requests).toEqual(["eth_signTypedData_v4"]);
  });

  await test.step("the phone sees the public answer, still without a price", async () => {
    await expect(phone.locator(".answer-big")).toHaveText("Yes");
    await expect(phone.locator("main")).not.toContainText("$");
    await phone.screenshot(shot("j1-10-public-answer-phone"));
  });
});
